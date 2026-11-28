#!/usr/bin/env python3
"""Enregistre le plugin natif de mise à jour GRIND et ses permissions Android."""
from __future__ import annotations

import re
import shutil
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ANDROID = ROOT / "android"
MANIFEST = ANDROID / "app" / "src" / "main" / "AndroidManifest.xml"
JAVA_ROOT = ANDROID / "app" / "src" / "main" / "java"
PLUGIN_SOURCE = ROOT / "scripts" / "android" / "GrindUpdaterPlugin.java"
RES = ANDROID / "app" / "src" / "main" / "res"
ANDROID_NS = "http://schemas.android.com/apk/res/android"
ET.register_namespace("android", ANDROID_NS)


def android_attr(name: str) -> str:
    return f"{{{ANDROID_NS}}}{name}"


def main() -> int:
    if not MANIFEST.is_file():
        raise SystemExit("AndroidManifest.xml absent : lancer d'abord `npx cap add android`.")
    if not PLUGIN_SOURCE.is_file():
        raise SystemExit(f"Plugin natif GRIND Updater introuvable : {PLUGIN_SOURCE}")

    tree = ET.parse(MANIFEST)
    root = tree.getroot()
    permission_name = "android.permission.REQUEST_INSTALL_PACKAGES"
    permission = next(
        (node for node in root.findall("uses-permission")
         if node.get(android_attr("name")) == permission_name),
        None,
    )
    if permission is None:
        permission = ET.Element("uses-permission")
        permission.set(android_attr("name"), permission_name)
        application = root.find("application")
        if application is not None:
            root.insert(list(root).index(application), permission)
        else:
            root.append(permission)

    provider_paths = RES / "xml" / "grind_media_file_paths.xml"
    if not provider_paths.is_file():
        raise SystemExit("Chemins FileProvider GRIND absents : configure_android.py doit être exécuté avant l'Updater.")
    paths_tree = ET.parse(provider_paths)
    paths_root = paths_tree.getroot()
    cache_path = next(
        (node for node in paths_root.findall("cache-path") if node.get("name") == "grind_update_cache"),
        None,
    )
    if cache_path is None:
        cache_path = ET.SubElement(paths_root, "cache-path")
    cache_path.set("name", "grind_update_cache")
    cache_path.set("path", "grind-updates/")
    ET.indent(paths_tree, space="    ")
    paths_tree.write(provider_paths, encoding="utf-8", xml_declaration=True)

    ET.indent(tree, space="    ")
    tree.write(MANIFEST, encoding="utf-8", xml_declaration=True)

    candidates = sorted(JAVA_ROOT.rglob("MainActivity.java")) if JAVA_ROOT.is_dir() else []
    if not candidates:
        raise SystemExit(f"MainActivity.java introuvable sous : {JAVA_ROOT}")
    activity = candidates[0]
    source = activity.read_text(encoding="utf-8")
    package_match = re.search(r"^package\s+([\w.]+);", source, re.MULTILINE)
    if not package_match:
        raise SystemExit(f"Déclaration package introuvable dans : {activity}")
    package_name = package_match.group(1)

    package_dir = JAVA_ROOT / Path(*package_name.split("."))
    package_dir.mkdir(parents=True, exist_ok=True)
    plugin_destination = package_dir / "GrindUpdaterPlugin.java"
    plugin_text = PLUGIN_SOURCE.read_text(encoding="utf-8").replace("__APP_PACKAGE__", package_name)
    plugin_destination.write_text(plugin_text, encoding="utf-8")

    plugin_import = f"import {package_name}.GrindUpdaterPlugin;"
    if plugin_import not in source:
        bridge_import = "import com.getcapacitor.BridgeActivity;"
        if bridge_import not in source:
            raise SystemExit("Import BridgeActivity introuvable dans MainActivity.java.")
        source = source.replace(bridge_import, bridge_import + "\n" + plugin_import, 1)

    registration = "registerPlugin(GrindUpdaterPlugin.class);"
    if registration not in source:
        super_call = re.search(r"super\.onCreate\(\s*savedInstanceState\s*\)\s*;", source)
        if super_call:
            source = source[:super_call.start()] + registration + "\n        " + source[super_call.start():]
        else:
            class_open = re.search(
                r"public\s+class\s+MainActivity\s+extends\s+BridgeActivity\s*\{",
                source,
            )
            if not class_open:
                raise SystemExit("Début de classe MainActivity introuvable.")
            method = (
                "\n    @Override\n"
                "    public void onCreate(android.os.Bundle savedInstanceState) {\n"
                "        registerPlugin(GrindUpdaterPlugin.class);\n"
                "        super.onCreate(savedInstanceState);\n"
                "    }\n"
            )
            source = source[:class_open.end()] + method + source[class_open.end():]

    activity.write_text(source, encoding="utf-8")
    print("Plugin GrindUpdater enregistré, permission d'installation et FileProvider configurés.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
