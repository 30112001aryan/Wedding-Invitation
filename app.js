// Venue visibility defaults to off for the review invitation and guest builds.
export const SHOW_VENUES = false;
// 1: both days; 2: 16 January, hotel and venue; 3: 16 January, venue only.
export const GUEST_GROUP = 1;
export const PREVIEW_ENABLED = true;

export function readInviteSettings(storage) {
  const defaults = {
    guestGroup: GUEST_GROUP,
    showVenues: SHOW_VENUES,
  };
  if (!PREVIEW_ENABLED) return defaults;
  try {
    storage ??= typeof window === "undefined" ? undefined : window.sessionStorage;
    const group = storage?.getItem("guestGroup");
    const show = storage?.getItem("showVenues");
    return {
      guestGroup: ["1", "2", "3"].includes(group) ? Number(group) : defaults.guestGroup,
      showVenues: show === "true" ? true : show === "false" ? false : defaults.showVenues,
    };
  } catch {
    return defaults;
  }
}

// PREVIEW_ONLY_START
export function calendarForGroup(calendar, group) {
  if (group === 1) return calendar;
  return calendar.replace(/BEGIN:VEVENT\r?\n[\s\S]*?END:VEVENT\r?\n/g, (event) => {
    if (event.includes("DTSTART;VALUE=DATE:20270115")) return "";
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

export function setVenueVisibility(root, announced = SHOW_VENUES) {
  if (announced) {
    for (const link of root.querySelectorAll("[data-venue]")) {
      const venue = venues[link.dataset.venue];
      link.textContent = link.hasAttribute("data-venue-short") ? venue.shortName : venue.name;
      link.href = venue.url;
      link.setAttribute("aria-label", `View ${venue.name} on Google Maps`);
    }
  }
  root.querySelectorAll("[data-venue-details]").forEach((element) => {
    element.hidden = !announced;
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

export function sceneTourStops(scenes, viewport, limit) {
  if (viewport <= 0) return [];
  const margin = Math.min(18, viewport * .035);
  const stops = [];
  const add = (position, hold) => {
    const y = Math.max(0, Math.min(limit, Math.round(position)));
    if (!stops.length || y > stops.at(-1).y + 16) stops.push({ y, hold });
  };
  for (const { top, bottom, hold, alignStart } of scenes) {
    if (bottom - top <= viewport) {
      add(alignStart ? top - margin : (top + bottom - viewport) / 2, hold);
      continue;
    }
    // Keep some of the previous view visible when a card grows on a short screen.
    const first = top - margin;
    const last = bottom - viewport + margin;
    const steps = Math.ceil((last - first) / (viewport * .82));
    for (let step = 0; step <= steps; step++) add(first + (last - first) * step / steps, hold);
  }
  return stops;
}

if (typeof document !== "undefined") {
  const { guestGroup, showVenues } = readInviteSettings();
  // PREVIEW_ONLY_START
  setVenueVisibility(document, showVenues);
  document.documentElement.dataset.guestGroup = String(guestGroup);
  document.querySelectorAll("[data-groups]").forEach((element) => {
    element.hidden = !element.dataset.groups.split(" ").includes(String(guestGroup));
  });
  if (guestGroup === 3) {
    document.getElementById("venue-map-label").textContent = "Your way to the wedding";
  }
  if (guestGroup !== 1) {
    document.getElementById("celebrations-label").textContent = guestGroup === 3 ? "Saturday evening" : "The wedding day";
    document.getElementById("celebration-duration").textContent = guestGroup === 3 ? "Celebrate with us." : "One day.";
    document.getElementById("celebration-dates").textContent = "16 January 2027 · Dehradun";
    document.getElementById("hotel-events").textContent = "16 January · Tilak & Saafa Bandhi and Baraat departure.";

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
        calendarLink.setAttribute("aria-label", "Save the wedding date to your calendar");
        calendarLink.hidden = false;
      })
      .catch(() => console.warn("Calendar download could not be loaded. Reload to try again."));
  }
  // PREVIEW_ONLY_END

  if (showVenues) {
    const block = document.querySelector(".venue-map-block");
    const loadMap = () => import("./venue-map.js?v=20261128-map")
      .then(({ initVenueMap }) => initVenueMap(document.getElementById("venue-map"), venues, guestGroup))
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
  const page = document.scrollingElement;
  const mobileTour = matchMedia("(max-width: 760px) and (prefers-reduced-motion: no-preference)");
  const sceneElements = [...document.querySelectorAll("[data-scene-hold]")];
  let tourTimer;
  let tourFrame;
  let tourPlaying = false;
  let tourPosition;
  const setTourControl = (state) => {
    const label = state === "playing" ? "Pause invitation tour" :
      state === "paused" ? "Resume invitation tour" : "Scroll down";
    scrollDown.setAttribute("aria-label", label);
    scrollDown.title = label;
    if (state) scrollDown.dataset.tour = state;
    else delete scrollDown.dataset.tour;
  };
  const pauseTour = (finished = false) => {
    if (!tourPlaying && !finished) return;
    clearTimeout(tourTimer);
    cancelAnimationFrame(tourFrame);
    tourPlaying = false;
    setTourControl(finished ? "" : "paused");
  };
  const advanceTour = () => {
    const from = page.scrollTop;
    const viewport = page.clientHeight;
    const scenes = sceneElements.flatMap((element) => {
      const { top, bottom, height } = element.getBoundingClientRect();
      return height ? [{
        top: top + from,
        bottom: bottom + from,
        hold: Number(element.dataset.sceneHold),
        alignStart: element.hasAttribute("data-scene-start"),
      }] : [];
    });
    const stops = sceneTourStops(scenes, viewport, page.scrollHeight - viewport);
    const index = stops.findIndex(({ y }) => y > from + 16);
    if (index < 0) {
      pauseTour(true);
      return;
    }
    const next = stops[index];
    const duration = next.y - from < viewport / 3 ? 900 : 1550;
    let startTime;
    const glide = (now) => {
      startTime ??= now;
      const progress = Math.min(1, (now - startTime) / duration);
      const eased = progress * progress * (3 - 2 * progress);
      tourPosition = from + (next.y - from) * eased;
      window.scrollTo({ top: tourPosition, behavior: "instant" });
      if (progress < 1) tourFrame = requestAnimationFrame(glide);
      else if (index === stops.length - 1) pauseTour(true);
      else tourTimer = setTimeout(advanceTour, next.hold);
    };
    tourFrame = requestAnimationFrame(glide);
  };
  const playTour = (delay = 0) => {
    if (!mobileTour.matches || document.hidden || tourPlaying) return;
    tourPlaying = true;
    tourPosition = page.scrollTop;
    setTourControl("playing");
    tourTimer = setTimeout(advanceTour, delay);
  };
  const syncScrollDown = () => {
    const atBottom = page.scrollTop + page.clientHeight >= page.scrollHeight - 1;
    if (tourPlaying && Math.abs(page.scrollTop - tourPosition) > 12) pauseTour();
    scrollDown.setAttribute("aria-disabled", String(atBottom));
  };
  const showPageControls = () => {
    musicToggle.hidden = false;
    scrollDown.hidden = false;
    syncScrollDown();
  };
  scrollDown.addEventListener("click", () => {
    if (tourPlaying) pauseTour();
    else if (scrollDown.getAttribute("aria-disabled") === "true") return;
    else if (mobileTour.matches && scrollDown.dataset.tour === "paused") playTour();
    else {
      window.scrollBy({ top: window.innerHeight * 0.85 });
    }
  });
  for (const type of ["pointerdown", "touchstart", "wheel", "keydown"]) {
    window.addEventListener(type, (event) => {
      if (!tourPlaying) return;
      const activatesButton = type === "pointerdown" || type === "touchstart" || event.key === "Enter" || event.key === " ";
      if (!activatesButton || !event.composedPath().includes(scrollDown)) pauseTour();
    }, { capture: true, passive: true });
  }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) pauseTour();
  });
  for (const type of ["pagehide", "blur", "hashchange"]) window.addEventListener(type, () => pauseTour());
  mobileTour.addEventListener?.("change", () => pauseTour(true));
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
      if (openInvitation.disabled && (!location.hash || location.hash === "#home")) {
        playTour(Number(sceneElements[0].dataset.sceneHold));
      }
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
