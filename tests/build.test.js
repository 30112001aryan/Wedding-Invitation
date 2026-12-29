import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync, mkdtempSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

test("Cloudflare publishing is manual and has no push, pull-request or scheduled trigger", () => {
  const workflow = readFileSync(new URL("../.github/workflows/deploy-guests.yml", import.meta.url), "utf8");
  assert.match(workflow, /on:\n  workflow_dispatch:/);
  assert.doesNotMatch(workflow, /^\s+(?:push|pull_request|schedule|workflow_run):/m);
  assert.match(workflow, /--group "\$RELEASE_GROUP" --venues "\$VENUE_VISIBILITY"/);
  assert.match(workflow, /CLOUDFLARE_API_TOKEN/);
  assert.match(workflow, /CLOUDFLARE_ACCOUNT_ID/);
});

test("guest builds remove other events and lock preview overrides in all venue states", async (t) => {
  const root = new URL("../", import.meta.url);
  const originalApp = readFileSync(new URL("app.js", root), "utf8");
  assert.match(readFileSync(new URL("index.html", root), "utf8"), /href="family-itinerary\.html" data-preview-only>Family Itinerary<\/a>/);
  assert.ok(existsSync(new URL("family-itinerary.html", root)));
  const output = mkdtempSync(join(tmpdir(), "wedding-invites-"));
  t.after(() => rmSync(output, { recursive: true, force: true }));
  for (const mode of ["hide", "show", "code-default"]) {
    const result = spawnSync("python3", ["scripts/build_invites.py", "--group", "all", "--venues", mode, "--out", output], {
      cwd: root, encoding: "utf8",
    });
    assert.equal(result.status, 0, result.stderr || result.stdout);
    for (const group of [1, 2, 3, 4]) {
      const directory = join(output, "group-" + group);
      const html = readFileSync(join(directory, "index.html"), "utf8");
      const js = readFileSync(join(directory, "app.js"), "utf8");
      const calendar = readFileSync(join(directory, "wedding.ics"), "utf8");
      const built = await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));
      const announced = mode !== "hide";
      const hotelAnnounced = mode === "code-default" ? group === 1 : mode === "show" && group !== 3;
      let storageReads = 0;
      assert.equal(built.PREVIEW_ENABLED, false);
      assert.equal(built.calendarForGroup, undefined);
      assert.deepEqual(built.readInviteSettings({ getItem() { storageReads++; return "3"; } }, "30112001aryan.github.io"), {
        guestGroup: group, showVenues: announced, showHotelVenue: hotelAnnounced,
      });
      assert.equal(storageReads, 0);
      assert.doesNotMatch(html, /family-itinerary|Family Itinerary|data-preview-only/);
      assert.equal(existsSync(join(directory, "family-itinerary.html")), false);
      assert.doesNotMatch(js, /PREVIEW_ONLY|calendarForGroup/);
      assert.match(html, /id="wedding-community"/);
      assert.match(html, /wa\.me\/919690307750/);
      assert.match(html, /app\.js\?v=[a-f0-9]{12}/);
      assert.equal((html.match(/class="event-card /g) || []).length, [6, 4, 1, 4][group - 1]);
      const eventImages = [...html.matchAll(/src="assets\/(event-[^"]+\.webp)"/g)];
      const expectedImages = group === 3 ? ["jaimala"] : [
        ...(group === 1 ? ["haldi", "sangeet"] : []),
        group === 4 ? "sangeet" : "tilak", "baraat", "pheras", "jaimala",
      ];
      assert.deepEqual(eventImages.map(([, file]) => file), expectedImages.map((name) => `event-${name}.webp`));
      for (const [, file] of eventImages) {
        assert.ok(existsSync(join(directory, "assets", file)));
      }
      if (group !== 1) assert.ok(!existsSync(join(directory, "assets/event-haldi.webp")));
      if (group === 3) assert.ok(!existsSync(join(directory, "assets/event-baraat.webp")));
      assert.equal((calendar.match(/BEGIN:VEVENT/g) || []).length, group === 1 || group === 4 ? 2 : 1);
      assert.doesNotMatch(html + calendar, /Mayra|Meh(?:a|e)ndi|Tel Baan|2:15 PM/);
      assert.match(html, /<strong>Mrs\. Mithlesh Rajendar Agarwal<\/strong> invites/);
      assert.match(html, /class="hero-host">\s*<strong>Mrs\. Mithlesh Rajendar Agarwal<\/strong>/);
      assert.match(html, /<h2>Saksham<\/h2>\s*<p><span>Son of<\/span>\s*<strong>Ritu Agarwal and Pankaj Agarwal<\/strong>/);
      assert.match(html, /<h2>Ayushi<\/h2>\s*<p><span>Daughter of<\/span>\s*<strong>Nirmal Gupta and Suresh Kumar Gupta<\/strong>/);
      const eveningTitle = group === 3 ? "Wedding Celebration" : "Jaimala & Dinner";
      assert.ok(new RegExp('<p class="event-time">7:00 PM onwards</p>\\s*<h4[^>]*>' + eveningTitle + '</h4>').test(html));
      if (group === 1) {
        assert.match(html, /<p class="event-time">12:30 PM<\/p>\s*<h4>Haldi<\/h4>/);
        assert.match(calendar, /Haldi at 12:30 PM/);
      } else if (group !== 4) {
        assert.doesNotMatch(html, /Haldi|Mehandi|Sangeet|15 January|15 & 16|Two days\./);
        assert.doesNotMatch(calendar, /DTSTART;VALUE=DATE:20270115/);
      }
      if (group === 3) {
        assert.doesNotMatch(html + js + calendar, /Tilak|Saafa|Madhuban|Welcomhotel|Baraat|Pheras|Seven vows|hotel-stay-form|forms\.gle/);
        assert.match(html, /Your presence and blessings would mean so much to us/);
        assert.match(html, /<h4[^>]*>Wedding Celebration<\/h4>\s*<p[^>]*>Join us for Jaimala and dinner/);
        assert.match(calendar, /DTSTART:20270116T133000Z/);
        assert.match(calendar, /SUMMARY:Saksham & Ayushi - Wedding Celebration/);
        assert.match(calendar, /DESCRIPTION:Jaimala & Dinner from 7:00 PM IST/);
        assert.doesNotMatch(html, /data-map-focus="hotel"/);
        assert.equal(existsSync(join(directory, "assets/venue-connection.geojson")), false);
      } else if (group === 4) {
        assert.match(html, /<p class="event-time">7:00 PM<\/p>\s*<h4>Sangeet<\/h4>/);
        assert.match(html, /<p class="event-time" data-groups="4">3:00 PM<\/p>\s*<h4 data-groups="4">Baraat Assembly<\/h4>/);
        assert.match(html, /<h4>Vedic Pheras<\/h4>/);
        assert.match(calendar, /DTSTART:20270116T093000Z/);
        assert.doesNotMatch(html + calendar, /Haldi|Tilak|departure|hotel-stay-form|forms\.gle/i);
        assert.equal(existsSync(join(directory, "assets/venue-connection.geojson")), false);
      } else {
        assert.match(html, /id="hotel-stay-form"/);
        assert.match(html, /One submission per family or travelling group/);
        assert.match(html, /<p class="event-time">12:00 PM<\/p>\s*<h4>Tilak & Saafa Bandhi<\/h4>/);
        assert.match(html, /<p class="event-time" data-groups="1 2">2:00 PM<\/p>\s*<h4 data-groups="1 2">Baraat Departure<\/h4>/);
        assert.match(html, /<h4>Vedic Pheras<\/h4>/);
        assert.match(calendar, /Vedic Pheras/);
      }
      assert.match(html, /<button[^>]+id="scroll-down"[^>]+aria-label="Scroll down"[^>]+hidden>/);
      assert.doesNotMatch(html, /Scroll to explore|View event timings|href="#hotel-stay-form"/);
      assert.doesNotMatch(html, /day-switch|data-day=/);
      const days = [...html.matchAll(/<div class="event-day" id="(day-\d+)"([^>]*)>/g)];
      assert.deepEqual(days.map(([, id]) => id), group === 1 || group === 4 ? ["day-15", "day-16"] : ["day-16"]);
      for (const [, , attrs] of days) assert.doesNotMatch(attrs, /\bhidden\b/);
      assert.equal(html.includes("Pool Deck"), hotelAnnounced && group === 1);
      assert.equal(html.includes("Upvan Lawns"), hotelAnnounced && (group === 1 || group === 4));
      assert.equal(html.includes("Phool Wari Banquet"), hotelAnnounced && group < 3);
      assert.equal(existsSync(join(directory, "assets/venue-connection.geojson")), hotelAnnounced && group < 3);
      if (!hotelAnnounced) {
        assert.doesNotMatch(html + js, /Madhuban|Welcomhotel|6eRzTdoQNGfgRrK2A|data-map-focus="(?:hotel|all)"/);
        if (group < 3) {
          const departure = html.match(/class="event-card baraat-card"[\s\S]*?<\/article>/)[0];
          assert.doesNotMatch(departure, /Regal Manor/);
        }
      }
      assert.equal(html.includes("Arrival details will be shared soon."), !announced);
      if (announced) {
        assert.doesNotMatch(html, /Venue to be announced/);
        assert.match(html, /Regal Manor by Grand Dream/);
        assert.match(html, /Malsi, Mussoorie Road, Dehradun/);
        assert.equal(existsSync(join(directory, "venue-map.js")), true);
        assert.deepEqual(Object.keys(built.venues), hotelAnnounced ? ["hotel", "wedding"] : ["wedding"]);
        assert.match(html, /href="https:\/\/maps\.app\.goo\.gl\/XsY1umToxdnqWJhc8"/);
        if (group === 4) {
          const assembly = html.match(/class="event-card baraat-card"[\s\S]*?<\/article>/)[0];
          assert.match(assembly, /Regal Manor/);
        }
      } else {
        assert.match(html, /Venue to be announced/);
        assert.doesNotMatch(html + js, /maps\.app\.goo\.gl|Regal Manor|Madhuban|Welcomhotel|Malsi, Mussoorie Road/);
        assert.deepEqual(built.venues, {});
        assert.equal(existsSync(join(directory, "venue-map.js")), false);
      }
      assert.equal(existsSync(join(directory, "README.md")), false);
      assert.equal(existsSync(join(directory, "cloudflare-projects.json")), false);
    }
  }
  assert.equal(readFileSync(new URL("app.js", root), "utf8"), originalApp);
});
