// Guest builds lock both venue settings at build time.
export const SHOW_VENUES = false;
export const SHOW_HOTEL_VENUE = false;
export const GUEST_GROUP = 1;
export const PREVIEW_ENABLED = true;

export function readInviteSettings(storage, hostname = globalThis.location?.hostname) {
  const reviewSite = PREVIEW_ENABLED && hostname === "30112001aryan.github.io";
  const defaults = {
    guestGroup: GUEST_GROUP,
    showVenues: SHOW_VENUES || reviewSite,
    showHotelVenue: SHOW_HOTEL_VENUE || reviewSite,
  };
  if (!PREVIEW_ENABLED) return defaults;
  try {
    storage ??= typeof window === "undefined" ? undefined : window.sessionStorage;
    const group = storage?.getItem("guestGroup");
    const show = storage?.getItem("showVenues");
    const hotel = storage?.getItem("showHotelVenue");
    const guestGroup = ["1", "2", "3", "4"].includes(group) ? Number(group) : defaults.guestGroup;
    const showVenues = show === "true" ? true : show === "false" ? false : defaults.showVenues;
    return {
      guestGroup,
      showVenues,
      showHotelVenue: showVenues && guestGroup !== 3 &&
        (hotel === "true" || (hotel !== "false" && (show === "true" || defaults.showHotelVenue))),
    };
  } catch {
    return defaults;
  }
}

// PREVIEW_ONLY_START
export function calendarForGroup(calendar, group) {
  if (group === 1) return calendar;
  return calendar.replace(/BEGIN:VEVENT\r?\n[\s\S]*?END:VEVENT\r?\n/g, (event) => {
    const friday = event.includes("DTSTART;VALUE=DATE:20270115");
    if (group === 4) {
      const start = friday ? "20270115T133000Z" : "20270116T093000Z";
      const title = friday ? "Sangeet" : "Baraat Assembly & Wedding";
      const description = friday
        ? "Sangeet at 7:00 PM IST."
        : "Baraat Assembly at 3:00 PM IST\\, Vedic Pheras at 5:00 PM IST\\,\r\n Jaimala & Dinner from 7:00 PM IST.";
      return event
        .replace(/^DTSTART;VALUE=DATE:.*$/m, "DTSTART:" + start)
        .replace(/^DTEND;VALUE=DATE:.*\r?\n/m, "")
        .replace(/^SUMMARY:.*/m, "SUMMARY:Saksham & Ayushi - " + title)
        .replace(/^DESCRIPTION:.*(?:\r?\n[ \t].*)*/m, "DESCRIPTION:" + description);
    }
    if (friday) return "";
    return group === 3
      ? event
          .replace("DTSTART;VALUE=DATE:20270116", "DTSTART:20270116T133000Z")
          .replace(/^DTEND;VALUE=DATE:20270117\r?\n/m, "")
          .replace(/^SUMMARY:.*/m, "SUMMARY:Saksham & Ayushi - Wedding Celebration")
          .replace(/^DESCRIPTION:.*(?:\r?\n[ \t].*)*/m, "DESCRIPTION:Jaimala & Dinner from 7:00 PM IST.")
      : event;
  });
}
// PREVIEW_ONLY_END

export const venues = {
  hotel: {
    name: "Welcomhotel by ITC Hotels, Madhuban, Dehradun",
    shortName: "Madhuban",
    coordinates: [30.3389692, 78.0582251],
    url: "https://maps.app.goo.gl/6eRzTdoQNGfgRrK2A",
  },
  wedding: {
    name: "Regal Manor by Grand Dream",
    shortName: "Regal Manor",
    coordinates: [30.3812036, 78.0752597],
    url: "https://maps.app.goo.gl/XsY1umToxdnqWJhc8",
  },
};

export function setVenueVisibility(root, announced = SHOW_VENUES, hotelAnnounced = announced) {
  for (const link of root.querySelectorAll("[data-venue]")) {
    if (announced && (link.dataset.venue !== "hotel" || hotelAnnounced)) {
      const venue = venues[link.dataset.venue];
      link.textContent = link.hasAttribute("data-venue-short") ? venue.shortName : venue.name;
      link.href = venue.url;
      link.setAttribute("aria-label", `View ${venue.name} on Google Maps`);
    } else {
      link.removeAttribute("href");
      link.removeAttribute("aria-label");
      link.textContent = "";
    }
  }
  root.querySelectorAll("[data-venue-details]").forEach((element) => {
    element.hidden = !announced || (element.dataset.venueDetails === "hotel" && !hotelAnnounced);
  });
  root.querySelectorAll("[data-venue-pending]").forEach((element) => {
    element.hidden = announced;
  });
}

// The countdown marks the wedding date at midnight in India, not the ceremony time.
export const weddingDay = Date.parse("2027-01-16T00:00:00+05:30");

export function remainingTime(now = Date.now()) {
  const seconds = Math.max(0, Math.ceil((weddingDay - now) / 1_000));
  return {
    days: Math.floor(seconds / 86_400),
    hours: Math.floor(seconds / 3_600) % 24,
    minutes: Math.floor(seconds / 60) % 60,
    seconds: seconds % 60,
  };
}

export function guestName(search) {
  return (new URLSearchParams(search).get("n") || "")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim()
    .slice(0, 80);
}

export function openingGeometry(rect, width, height) {
  const doorWidth = rect.right - rect.left;
  const doorHeight = rect.bottom - rect.top;
  const scale = Math.max(width / doorWidth, height / doorHeight) * 1.12;
  const destination = {
    left: (width - doorWidth * scale) / 2,
    right: (width + doorWidth * scale) / 2,
    top: (height - doorHeight * scale) / 2,
    bottom: (height + doorHeight * scale) / 2,
  };
  return {
    scale,
    x: (width / 2 - (rect.left + rect.right) / 2) * scale,
    y: (height / 2 - (rect.top + rect.bottom) / 2) * scale,
    keyframes: [rect, destination].map(({ left, top, right, bottom }) => ({
      clipPath: `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${left}px ${top}px, ${left}px ${bottom}px, ${right}px ${bottom}px, ${right}px ${top}px, ${left}px ${top}px)`,
    })),
  };
}

export function pauseMusicInBackground(page, music, syncMusic) {
  let resumeOnReturn = false;
  const pauseMusic = () => {
    if (music.paused) return;
    resumeOnReturn = !music.muted;
    music.pause();
  };
  const resumeMusic = () => {
    if (page.hidden || !page.hasFocus() || !resumeOnReturn) return;
    resumeOnReturn = false;
    if (!music.muted) music.play().catch(syncMusic);
  };
  page.addEventListener("visibilitychange", () => {
    if (page.hidden) pauseMusic();
    else resumeMusic();
  });
  page.defaultView.addEventListener("pagehide", pauseMusic);
  page.defaultView.addEventListener("pageshow", resumeMusic);
  page.defaultView.addEventListener("blur", pauseMusic);
  page.defaultView.addEventListener("focus", resumeMusic);
}

if (typeof document !== "undefined") {
  const { guestGroup, showVenues, showHotelVenue } = readInviteSettings();
  // PREVIEW_ONLY_START
  setVenueVisibility(document, showVenues, showHotelVenue);
  document.documentElement.dataset.guestGroup = String(guestGroup);
  document.querySelectorAll("[data-groups]").forEach((element) => {
    const outsideGroup = !element.dataset.groups.split(" ").includes(String(guestGroup));
    element.hidden = outsideGroup || (element.hasAttribute("data-venue-details") && element.hidden);
  });
  if (!showHotelVenue) {
    document.getElementById("venue-map-label").textContent = "Your way to the wedding";
    document.querySelector(".venue-grid").setAttribute("data-single-venue", "");
  }
  if (guestGroup === 2 || guestGroup === 3) {
    document.getElementById("celebrations-label").textContent = guestGroup === 3 ? "Saturday evening" : "The wedding day";
    document.getElementById("celebration-duration").textContent = guestGroup === 3 ? "Celebrate with us." : "One day.";
    document.getElementById("celebration-dates").textContent = "16 January 2027 · Dehradun";
    document.getElementById("hotel-events").textContent = "16 January · Tilak & Saafa Bandhi and Baraat departure.";
  }
  if (guestGroup === 4) {
    document.getElementById("hotel-events").textContent = "15 January · Sangeet at Upvan Lawns.";
  }

  if (guestGroup !== 1) {
    const calendarLink = document.querySelector(".header-date");
    calendarLink.hidden = true;
    fetch(calendarLink.href)
      .then((response) => {
        if (!response.ok) throw new Error("Calendar unavailable");
        return response.text();
      })
      .then((calendar) => {
        const content = calendarForGroup(calendar, guestGroup);
        calendarLink.href = URL.createObjectURL(new Blob([content], { type: "text/calendar;charset=utf-8" }));
        calendarLink.download = "saksham-ayushi-wedding.ics";
        if (guestGroup !== 4) calendarLink.setAttribute("aria-label", "Save the wedding date to your calendar");
        calendarLink.hidden = false;
      })
      .catch(() => console.warn("Calendar download could not be loaded. Reload to try again."));
  }
  // PREVIEW_ONLY_END

  if (showVenues) {
    const block = document.querySelector(".venue-map-block");
    const mapVenues = showHotelVenue ? venues : { wedding: venues.wedding };
    const loadMap = () => import("./venue-map.js?v=20261228-regal-manor")
      .then(({ initVenueMap }) => initVenueMap(document.getElementById("venue-map"), mapVenues, guestGroup))
      .catch(() => {
        document.getElementById("venue-map").dataset.unavailable = "true";
        block.querySelector(".venue-map-controls").hidden = true;
        block.querySelector(".map-status").textContent = "Use the venue links below to open Google Maps.";
      });
    if ("IntersectionObserver" in window) {
      const observer = new IntersectionObserver((entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect();
          loadMap();
        }
      }, { rootMargin: "150px" });
      observer.observe(block);
    } else {
      loadMap();
    }
  }

  const music = document.getElementById("invitation-music");
  const musicToggle = document.getElementById("music-toggle");
  const syncMusic = () => {
    const silent = music.muted || music.paused;
    const label = silent ? "Unmute music" : "Mute music";
    musicToggle.setAttribute("aria-pressed", String(silent));
    musicToggle.setAttribute("aria-label", label);
    musicToggle.title = label;
  };
  music.controls = false;
  syncMusic();
  pauseMusicInBackground(document, music, syncMusic);
  for (const event of ["playing", "pause", "volumechange", "error"]) {
    music.addEventListener(event, syncMusic);
  }
  musicToggle.addEventListener("click", () => {
    const silent = music.muted || music.paused;
    music.muted = !silent;
    if (silent) music.play().catch(syncMusic);
    syncMusic();
  });
  const scrollDown = document.getElementById("scroll-down");
  const syncScrollDown = () => {
    const page = document.scrollingElement;
    const atBottom = page.scrollTop + page.clientHeight >= page.scrollHeight - 1;
    scrollDown.setAttribute("aria-disabled", String(atBottom));
  };
  const showPageControls = () => {
    musicToggle.hidden = false;
    scrollDown.hidden = false;
    syncScrollDown();
  };
  scrollDown.addEventListener("click", () => {
    if (scrollDown.getAttribute("aria-disabled") !== "true") {
      window.scrollBy({ top: window.innerHeight * 0.85 });
    }
  });
  window.addEventListener("scroll", syncScrollDown, { passive: true });
  window.addEventListener("resize", syncScrollDown);

  const welcomeCover = document.getElementById("welcome-cover");
  const openInvitation = document.getElementById("open-invitation");
  if (typeof welcomeCover.showModal === "function") {
    document.documentElement.classList.add("invitation-closed");
    welcomeCover.showModal();
    welcomeCover.addEventListener("close", () => {
      document.documentElement.classList.remove("invitation-closed");
      showPageControls();
      document.getElementById("couple-names").focus({ preventScroll: true });
    });
    openInvitation.addEventListener("click", () => {
      // Start within the seal's click so mobile browsers allow the audio.
      music.play().catch(syncMusic);
      openInvitation.disabled = true;
      if (matchMedia("(prefers-reduced-motion: reduce)").matches ||
          typeof welcomeCover.animate !== "function") {
        welcomeCover.close();
        return;
      }
      const stage = welcomeCover.querySelector(".jharokha-stage");
      const backdrop = welcomeCover.querySelector(".cover-backdrop");
      const left = welcomeCover.querySelector(".jharokha-left").getBoundingClientRect();
      const right = welcomeCover.querySelector(".jharokha-right").getBoundingClientRect();
      const geometry = openingGeometry({
        left: left.left, right: right.right, top: left.top, bottom: left.bottom,
      }, welcomeCover.clientWidth, welcomeCover.clientHeight);
      const timing = {
        delay: 390, duration: 1190, easing: "cubic-bezier(0.62, 0, 0.24, 1)", fill: "both",
      };
      welcomeCover.classList.add("is-opening");
      const camera = stage.animate([
        { transform: "translate(0px, 0px) scale(1)" },
        { transform: `translate(${geometry.x}px, ${geometry.y}px) scale(${geometry.scale})` },
      ], timing);
      const reveal = backdrop.animate(geometry.keyframes, timing);
      Promise.allSettled([camera.finished, reveal.finished]).then(() => {
        if (welcomeCover.open) welcomeCover.close();
      });
    }, { once: true });
  } else {
    showPageControls();
  }

  const name = guestName(location.search);
  if (name) {
    document.getElementById("guest-greeting").textContent = `Dear ${name},`;
    document.getElementById("cover-recipient").textContent = `For ${name}`;
  }

  const updateCountdown = () => {
    const now = Date.now();
    for (const [unit, value] of Object.entries(remainingTime(now))) {
      document.getElementById(unit).textContent = String(value).padStart(
        2,
        "0",
      );
    }
    if (now >= weddingDay) {
      document.getElementById("countdown-heading").textContent =
        now < weddingDay + 86_400_000
          ? "Today, our forever begins"
          : "A beautiful beginning, forever cherished";
    }
  };
  updateCountdown();
  setInterval(updateCountdown, 1_000);

  if (
    "IntersectionObserver" in window &&
    !matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("visible");
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.08 },
    );
    document.documentElement.classList.add("js-reveals");
    document
      .querySelectorAll(".reveal")
      .forEach((element) => observer.observe(element));
  }
}
