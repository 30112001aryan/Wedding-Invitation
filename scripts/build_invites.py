#!/usr/bin/env python3
"""Build guest-specific static invitations without changing the review website."""
import argparse
import hashlib
import json
import re
import shutil
import subprocess
from dataclasses import dataclass, field
from html import escape
from html.parser import HTMLParser
from pathlib import Path
from xml.sax.saxutils import quoteattr

ROOT = Path(__file__).resolve().parents[1]
VOID = set("area base br col embed hr img input link meta param source track wbr".split())


@dataclass
class Element:
    tag: str
    attrs: dict = field(default_factory=dict)
    children: list = field(default_factory=list)
    opening: str = ""
    self_closing: bool = False
    changed: bool = False

    def set(self, name, value):
        self.attrs[name] = value
        self.changed = True

    def unhide(self):
        self.attrs.pop("hidden", None)
        self.changed = True

    def render(self):
        if self.tag == "root":
            return "".join(child.render() if isinstance(child, Element) else child for child in self.children)
        opening = self.opening
        if self.changed:
            attrs = "".join(" " + key + ("" if value is None else "=" + quoteattr(value))
                            for key, value in self.attrs.items())
            opening = "<" + self.tag + attrs + ("/>" if self.self_closing else ">")
        if self.tag in VOID or self.self_closing:
            return opening
        return opening + "".join(child.render() if isinstance(child, Element) else child
                                 for child in self.children) + "</" + self.tag + ">"


class Document(HTMLParser):
    def __init__(self, text):
        super().__init__(convert_charrefs=False)
        self.root = Element("root")
        self.stack = [self.root]
        self.feed(text)
        self.close()

    def handle_starttag(self, tag, attrs):
        node = Element(tag, dict(attrs), opening=self.get_starttag_text())
        self.stack[-1].children.append(node)
        if tag not in VOID:
            self.stack.append(node)

    def handle_startendtag(self, tag, attrs):
        self.stack[-1].children.append(Element(tag, dict(attrs), opening=self.get_starttag_text(), self_closing=True))

    def handle_endtag(self, tag):
        for index in range(len(self.stack) - 1, 0, -1):
            if self.stack[index].tag == tag:
                del self.stack[index:]
                break

    def handle_data(self, text):
        self.stack[-1].children.append(text)

    def handle_entityref(self, name):
        self.handle_data("&" + name + ";")

    def handle_charref(self, name):
        self.handle_data("&#" + name + ";")

    def handle_comment(self, text):
        self.handle_data("<!--" + text + "-->")

    def handle_decl(self, text):
        self.handle_data("<!" + text + ">")


def build(group, venue_mode, output, projects):
    # Reuse the source configuration and calendar formatter rather than maintain a second itinerary.
    config = json.loads(subprocess.check_output([
        "node", "--input-type=module", "-e",
        """import {venues, SHOW_VENUES, calendarForGroup} from './app.js';
import {readFileSync} from 'node:fs';
console.log(JSON.stringify({venues, showVenues: SHOW_VENUES,
calendar: calendarForGroup(readFileSync('wedding.ics','utf8'), Number(process.argv[1]))}));""",
        str(group),
    ], cwd=ROOT, text=True))
    announced = config["showVenues"] if venue_mode == "code-default" else venue_mode == "show"
    project = projects[str(group)]
    if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", project):
        raise ValueError("Invalid Cloudflare project name: " + project)
    site_url = "https://" + project + ".pages.dev/"
    target = output / ("group-" + str(group))
    if target == ROOT or ROOT.is_relative_to(target):
        raise ValueError("The build output cannot replace the source checkout")
    if target.exists():
        if not (target / ".invite-build").is_file():
            raise ValueError("Refusing to replace an unrecognised output folder: " + str(target))
        shutil.rmtree(target)
    target.mkdir(parents=True)
    (target / ".invite-build").write_text("Generated invitation build\n")

    ignored = [".DS_Store", "*.log"]
    if not announced:
        ignored += ["vendor", "venue-connection.geojson"]
    elif group == 3:
        ignored += ["venue-connection.geojson"]
    shutil.copytree(ROOT / "assets", target / "assets", ignore=shutil.ignore_patterns(*ignored))
    shutil.copyfile(ROOT / "styles.css", target / "styles.css")
    if announced:
        shutil.copyfile(ROOT / "venue-map.js", target / "venue-map.js")

    js = (ROOT / "app.js").read_text()
    js, count = re.subn(r"^[ \t]*// PREVIEW_ONLY_START\n.*?^[ \t]*// PREVIEW_ONLY_END\n",
                        "", js, flags=re.M | re.S)
    if count != 2:
        raise ValueError("Expected both preview-only source sections")
    for name, value in [("GUEST_GROUP", str(group)), ("SHOW_VENUES", str(announced).lower()),
                        ("PREVIEW_ENABLED", "false")]:
        js, count = re.subn(r"export const " + name + r" = (?:true|false|[123]);",
                            "export const " + name + " = " + value + ";", js, count=1)
        if count != 1:
            raise ValueError("Missing source setting: " + name)
    selected_venues = ({key: value for key, value in config["venues"].items()
                        if group != 3 or key == "wedding"} if announced else {})
    js, count = re.subn(r"export const venues = \{.*?\n\};",
                        lambda _: "export const venues = " + json.dumps(selected_venues, ensure_ascii=False) + ";",
                        js, count=1, flags=re.S)
    if count != 1:
        raise ValueError("Missing venue configuration")
    if announced:
        map_hash = hashlib.sha256((target / "venue-map.js").read_bytes()).hexdigest()[:12]
        js = re.sub(r"\./venue-map\.js\?[^\"']+", "./venue-map.js?v=" + map_hash, js)
    (target / "app.js").write_text(js)
    (target / "wedding.ics").write_bytes(config["calendar"].encode())
    app_hash = hashlib.sha256(js.encode()).hexdigest()[:12]
    css_hash = hashlib.sha256((target / "styles.css").read_bytes()).hexdigest()[:12]
    document = Document((ROOT / "index.html").read_text())

    def prune(node):
        if not isinstance(node, Element):
            return node
        attrs = node.attrs
        classes = attrs.get("class", "").split()
        identity = attrs.get("id")
        if ("data-groups" in attrs and str(group) not in attrs["data-groups"].split()
                or group != 1 and ("day-switch" in classes or identity == "day-15")
                or not announced and "data-venue-details" in attrs
                or announced and "data-venue-pending" in attrs
                or not announced and node.tag == "link" and "vendor/leaflet" in attrs.get("href", "")):
            return None
        node.children = [child for item in node.children if (child := prune(item)) is not None]
        if node.tag == "html":
            node.set("data-guest-group", str(group))
        if announced and "data-venue-details" in attrs:
            node.unhide()
        if group != 1:
            replacements = {
                "celebrations-label": "The wedding day",
                "celebration-duration": "One day.",
                "celebration-dates": "16 January 2027 · Dehradun",
                "hotel-events": "16 January · Tilak & Saafa Bandhi and Baraat departure.",
            }
            if identity in replacements:
                node.children = [escape(replacements[identity])]
            if identity in ("day-16", "single-day"):
                node.unhide()
            if "header-date" in classes:
                node.set("aria-label", "Save the wedding date to your calendar")
            if node.tag == "meta" and (attrs.get("name") in ("description", "twitter:description")
                                      or attrs.get("property") == "og:description"):
                node.set("content", "Celebrate Saksham and Ayushi’s wedding with Agarwal's on 16 January 2027 in Dehradun.")
        if group == 3:
            if identity == "venue-map-label":
                node.children = ["Your way to the wedding"]
            if "baraat-card" in classes:
                for child in node.children:
                    if isinstance(child, Element) and "event-time" in child.attrs.get("class", "").split():
                        child.children = ["3:00 PM"]
                    elif isinstance(child, Element) and child.tag == "h3":
                        child.children = ["Baraat Assembly"]
                    elif isinstance(child, Element) and child.tag == "p" and "event-venue" not in child.attrs.get("class", "").split():
                        child.children = ["Come together to welcome the baraat with music and joy."]
        if "data-venue" in attrs:
            venue = selected_venues[attrs["data-venue"]]
            node.set("href", venue["url"])
            node.set("aria-label", "View " + venue["name"] + " on Google Maps")
            node.children = [escape(venue["shortName"] if "data-venue-short" in attrs else venue["name"])]
        if node.tag == "script" and attrs.get("src", "").startswith("app.js"):
            node.set("src", "app.js?v=" + app_hash)
        if node.tag == "link" and attrs.get("href", "").startswith("styles.css"):
            node.set("href", "styles.css?v=" + css_hash)
        if node.tag == "meta" and attrs.get("property") == "og:url":
            node.set("content", site_url)
        return node

    prune(document.root)
    (target / "index.html").write_text(document.root.render())
    for file in target.rglob("*"):
        if file.is_file() and file.stat().st_size > 25 * 1024 * 1024:
            raise ValueError("Cloudflare Pages asset exceeds 25 MiB: " + str(file))
    return {"group": group, "project": project, "directory": str(target), "showVenues": announced, "url": site_url}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--group", choices=["all", "1", "2", "3"], default="all")
    parser.add_argument("--venues", choices=["code-default", "show", "hide"], default="code-default")
    parser.add_argument("--out", type=Path, default=ROOT / "dist")
    args = parser.parse_args()
    projects = json.loads((ROOT / "cloudflare-projects.json").read_text())
    output = args.out.resolve()
    groups = [1, 2, 3] if args.group == "all" else [int(args.group)]
    sites = [build(group, args.venues, output, projects) for group in groups]
    (output / "release.json").write_text(json.dumps({"sites": sites}, indent=2) + "\n")
    for site in sites:
        print("Built Group", site["group"], "for", site["url"], "(venues:", site["showVenues"], ")")


if __name__ == "__main__":
    main()
