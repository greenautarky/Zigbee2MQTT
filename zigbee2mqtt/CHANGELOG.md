## 2.14.4-1

- **Zigbee2MQTT 2.12.1 -> 2.14.4** (CANDIDATE for BOSv1.6.3, Odoo #2379, WP1 of #2378). Upstream stable. Locks zigbee-herdsman **11.3.0** (was 10.6.1; 11.0.0 is a breaking "unified transport" rewrite), zigbee-herdsman-converters **26.139.0** (was 26.76.0) and the zigbee2mqtt-windfront 2.15.5 frontend (was 2.12.0). The N68 review of every Zigbee2MQTT, herdsman and converters release in between is in the pull request ("Upstream changes reviewed").
- **New device definition: SONOFF TP-WGZBA** (thermostat panel) is supported by the pinned converters (it was not in 26.76.0). Firmware gates for its newer features (>= 1.0.6) arrive with converters >= 26.140; they are NOT in this build.
- **GA herdsman patch (#1221, NWK frame-counter guard)** re-reviewed for herdsman 11.3.0: anchor unchanged and unique, guard and seam tests green on 11.3.0 (red proof on unpatched herdsman: 14/14 fail). The patch still fails the build on any other herdsman version.
- **GA external converters** unchanged. The TRVZB converter (#2121) stays: converters 26.139.0 drops a fresh `temporaryModeTemp=0` itself, but only the GA converter also clears a `0` already in the state cache (upstream's own fix for that is converters 26.143.0). Fixtures now also guard S26R2ZB, TP-WGZBA, SNZB-03 and SNZB-04 against accidental changes.
- **Build:** the `--no-optional` flag is dropped from the build-stage `pnpm install` (TypeScript 7 compiles with a native binary delivered as an optional package; upstream did the same). aarch64 and amd64 move to the Alpine 3.24 base (Node 24), in step with upstream. armv7 stays on Alpine 3.21 (Node 22.23.5; the Node floor for CVE-2026-111497 is enforced at build time: 22.23.4 on armv7, 24.22.1 elsewhere).
- **Behaviour changes to know about:** TRVZB `temperature_sensor_select` options are now `local_temperature` / `remote_temperature` / `remote_source_offline` (were `internal` / `external` / `external_2` / `external_3`); `screen_orientation` is a new TRVZB setting; Zigbee2MQTT republishes retained messages on MQTT reconnect; the frontend is served by `srvx` instead of `express`. No configuration migration: `configuration.yaml` stays at version 5.
- **Deprecation:** upstream ends 32-bit support when Node 22 reaches end of life (April 2027). 2.14.x is the last line we can expect to build for armv7 without our own Node.

## 2.12.1-13

- **TRVZB timer converter: `timer_mode_target_temp=0` no longer floods the log (Odoo #2121).** A GA external converter (`ga-trvzb-timer-target-zero.mjs`, installed like the other GA converters) handles the value 0 that the SONOFF TRVZB reports in timer mode. Other devices resolve exactly as before; fixtures check this against the pinned zigbee-herdsman-converters.
- **Publish gate (immutability).** The publish workflow refuses to rebuild a version that already exists in the registry, so a version names exactly one build. No runtime change.

## 2.12.1-12

- **GA external converters, starting with the TS0014 on/off countdown (Odoo #1934, KB #354).** The add-on now ships device converters under `/ga-converters`. At start it installs them into `<data_path>/external_converters/`, which Zigbee2MQTT 2.x loads.
  - First converter: `ga-ts0014-countdown.mjs`. It is the built-in TS0014 definition with `onOffCountdown: true`, and it matches **only** `_TZ3000_cxw02yp3` ("4CH Zigbee Switch Module-L"). The relay then exposes `countdown_l1…l4`, the device-side dead-man ga_heating requires for underfloor heating.
  - The firmware countdown was measured on a GA bench device on 2026-11-11: armed for 900 s, the relay switched OFF by itself after exactly 900 s.
  - Every other device, including other TS0014 manufacturers, the TS0004 and TRVs, resolves exactly as before. Unit fixtures check this against the zigbee-herdsman-converters version the pinned Zigbee2MQTT locks.
- **Install rules** (`install_ga_converters` in the entrypoint):
  - Installation is idempotent: an identical file is not rewritten.
  - A same-named file without the `// GA-MANAGED external converter` marker is the owner's. It is never overwritten, and the add-on logs a WARNING.
  - A GA-marked file the image no longer ships is removed. Unmarked files are never removed.
- **Decision (Thomas, 2026-11-11):** relays with an N terminal and a countdown (TS0004 and comparable) are the standard for underfloor heating. The TS0014 "Module-L" is the exception for the first pilot. It has no N terminal and needs at least 10 W per channel.

## 2.12.1-11

- **Security rebuild, no source change (Odoo #1431).** Rebuilt so the image-time `apk upgrade` pulls `brotli-libs` 1.1.1-r0 (Alpine 3.21), which fixes CVE-2026-111497; 2.12.1-10 shipped 1.1.0-r2. Zigbee2MQTT, the zigbee-herdsman patch and the NWK guard are unchanged.

## 2.12.1-10

- **NWK counter guard: log level by deficit (Odoo #1221).** The guard's behaviour is
  unchanged (same compare, same raise to backup + 8192, same read-back). Only the log
  level and the status file differ: a deficit (backup - NCP) of at most 4096 is the
  expected NCP persistence lag and is logged at INFO; a deficit above 4096 is a real
  anomaly and stays WARNING. `/share/ga-z2m-nwk-counter-guard.json` now records
  `deficit` and `level` (`info` / `warning`) whenever the counter went backwards.
  ERROR paths (raise rejected, uint32 overflow, guard failure) are unchanged.

## 2.12.1-9

- **NWK frame-counter guard at every Zigbee start (Odoo #1221).** The EFR32 coordinator
  stores its outgoing NWK frame counter only in 4096-frame steps. After a restore that
  raised the counter, an NCP reset (e.g. the consent reboot) could resume *below* frames
  already sent, so devices dropped our commands as replays (setpoint writes timed out,
  reports still arrived). A small, isolated zigbee-herdsman patch now runs on the
  "Adapter network matches config" start path:
  - reads the NCP counter and compares it with `coordinator_backup.json`;
  - NCP < backup: logs a WARNING with both values and raises the counter to
    backup + 8192, then reads it back to verify;
  - the NCP rejects the raise (or the read-back does not show it): logs an ERROR and
    writes `state: rejected` to `/share/ga-z2m-nwk-counter-guard.json`. It does **not**
    leave and re-form the network (that drops the child table; not proven safe for joined
    devices). Every start that resumes the existing network writes that file, with a
    timestamp (`ok` / `raised` / `rejected` / `error` /
    `no-backup`).
  - equal or higher: quiet (info level only).
- The guard compares against the backup that Zigbee2MQTT writes on every clean stop
  (SIGTERM from the Supervisor on add-on stop or host reboot, within the add-on's 30 s
  `timeout`), so a reboot leaves a fresh high-water mark. After an unclean power loss the
  daily backup is used; the 8192 margin covers part of that gap, not all of it.
- Patch: `common/herdsman-patch/` (applied at image build, pinned to herdsman 10.6.1; the
  build fails on another version or if the anchor is not found exactly once).
- CI: `herdsman-patch-test.yml` runs 10 tests against the patched npm herdsman,
  including the real `initTrustCenter`, and requires the same tests to fail unpatched.
- Zigbee2MQTT itself is unchanged (2.12.1); log level unchanged (`warning`).

## 2.12.1-8

- **Zigbee2MQTT logs at `warning`, to the console only.** At `info` it logged every
  MQTT payload twice: into the container log (the persistent journal) and into a
  file under `<data_path>/log`. That was about 1 MB/h of storage writes that
  nothing reads.
  - fresh installs: `advanced.log_level: warning` and `advanced.log_output: [console]`
    are written into the seeded `configuration.yaml`;
  - existing installs without those keys: supplied through
    `ZIGBEE2MQTT_CONFIG_ADVANCED_LOG_LEVEL` / `…_LOG_OUTPUT`;
  - a `log_level` or `log_output` the owner has set is never overridden.
- Errors still arrive everywhere they are read. Both consumers of
  `zigbee2mqtt/bridge/logging` act on level `error` only (ga_manager's command-outcome
  classifier, ga_heating's schedule-rejection watch).
- Existing log files under `<data_path>/log` are left in place; Zigbee2MQTT rotates them.
- CI: `common/test/test-entrypoint-device-options.sh` gains the logging cases (15 checks;
  4 red on 2.12.1-7).
- Zigbee2MQTT itself is unchanged (2.12.1).

## 2.12.1-7

- **Link-quality sensors are created enabled in Home Assistant.** Zigbee2MQTT 2.12.1
  announces `linkquality` with `enabled_by_default: false`. The add-on now sets the
  global override `device_options: {homeassistant: {linkquality: {enabled_by_default: true}}}`:
  - fresh installs: written into the seeded `configuration.yaml`;
  - existing installs without `device_options`: supplied through
    `ZIGBEE2MQTT_CONFIG_DEVICE_OPTIONS` (Zigbee2MQTT persists it on its next settings write);
  - an existing `device_options` block is never replaced; if it has no linkquality
    override, the add-on logs a WARNING.
- Scope: the override changes the discovery payload. Home Assistant applies
  `enabled_by_default` only when it first creates an entity; link-quality entities that
  already exist as disabled stay disabled.
- A per-device `homeassistant:` block in `devices.<ieee>` replaces the global one for that
  device (shallow merge in Zigbee2MQTT).
- New CI: `common/test/test-entrypoint-device-options.sh` runs the live entrypoint against
  three fixtures (`.github/workflows/entrypoint-test.yml`).
- Zigbee2MQTT itself is unchanged (2.12.1).

## 2.12.1-6

- Publishing no longer overwrites a version that is already published; a merge after a branch build keeps the tested image.
- Same change as 2.12.1-5, released under a new number: the merge to master rebuilds the image, and a version must name one artefact. 2.12.1-5 stays the pre-merge build.

## 2.12.1-5

- **Rebuild with a refreshed base layer; Zigbee2MQTT itself is unchanged (2.12.1).**
  The Home Assistant armv7 base image (`armv7-base:3.21`) has not been rebuilt since
  2025-11, so its Alpine packages and its `tempio` helper were frozen at that date.
  `common/Dockerfile` now runs `apk upgrade` (current Alpine 3.21 packages, Node
  22.22 → 22.23) and replaces `tempio` with upstream release 2026.07.0 (sha256-verified).
  Applies to all three arches.
- No change to options, the data directory or the configuration format.
- Needs the armv7 canary check from `GA-ARMV7-MAINTENANCE.md` before the OS pin moves.

## 2.12.1-4

- **Version bump with no content change, and that is the point.** Merging this branch
  to `master` touches `zigbee2mqtt/config.json`, `common/**` and `publish.yaml` — all
  three of the publish trigger's paths — so the merge fires a publish. On `master` that
  publish writes `:latest` and `:<version>` unconditionally, with none of the
  `is_default_branch` gating the sibling pipelines have.
- Without this bump it would have rewritten **`:2.12.1-3`**: the tag the OS pins in
  `addon-images.json`, and the exact image running on the canary that passed 41 of 41
  device checks unpatched on 2026-08-24. The pin would still read `2.12.1-3` and would
  resolve to a freshly built artefact nobody had tested — same version string, different
  image, which is the hardest form of drift to notice.
- The version string IS the docker tag IS what the OS pins (ADR-0018). A new artefact
  therefore gets a new version. `2.12.1-3` stays exactly as it was proven; the OS pin
  moves to `-4` as its own deliberate step, when there is a reason to test it.
- No functional change to the add-on.

## 2.12.1-1
- Updated Zigbee2MQTT to version [`2.12.1`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/2.12.1)
- GreenAutarky self-build: publish to `ghcr.io/greenautarky/ga_zigbee2mqtt-{arch}` for **aarch64, amd64 and armv7**. Upstream dropped armv7 after 2.6.3-1; we rebuild it on the Alpine 3.21 / Node 22 base so the iHost (armv7) fleet can move past 2.6.3.
- Dockerfile synced to upstream: install the exact pinned `pnpm` from `package.json` (required for `--frozen-lockfile` on 2.12.x), base-image curl validation, container HEALTHCHECK.

## 2.1.1-1
- Updated Zigbee2MQTT to version [`2.1.1`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/2.1.1)

## 2.1.0-1
- Updated Zigbee2MQTT to version [`2.1.0`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/2.1.0)

## 2.0.0-2

- Fix addon crashing on serialport open on certain systems (e.g. Rpi4) [#25464](https://github.com/Koenkk/zigbee2mqtt/issues/25464)

## 2.0.0-1

- Updated Zigbee2MQTT to version [`2.0.0`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/2.0.0)
- Be aware of [**breaking changes**](https://github.com/Koenkk/zigbee2mqtt/discussions/24198).
- This version requires at least Home Assisant 2024.9

## 1.42.0-2

- Attempt to fix https://github.com/zigbee2mqtt/hassio-zigbee2mqtt/issues/664

## 1.42.0-1

- Updated Zigbee2MQTT to version [`1.42.0`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.42.0)

## 1.41.0-1

- Updated Zigbee2MQTT to version [`1.41.0`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.41.0)

## [Unreleased]

- Mount addon specific configuration into the addon container (`/addon_config`)

## 1.40.2-1

- Updated Zigbee2MQTT to version [`1.40.2`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.40.2)

## 1.40.1-1

- Updated Zigbee2MQTT to version [`1.40.1`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.40.1)

## 1.40.0-1

- Updated Zigbee2MQTT to version [`1.40.0`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.40.0)

## 1.39.1-1

- Updated Zigbee2MQTT to version [`1.39.1`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.39.1)

## 1.39.0-1

- Updated Zigbee2MQTT to version [`1.39.0`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.39.0)

## 1.38.0-1

- Updated Zigbee2MQTT to version [`1.38.0`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.38.0)

## 1.37.1-1

- Updated Zigbee2MQTT to version [`1.37.1`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.37.1)

## 1.37.0-1

- Updated Zigbee2MQTT to version [`1.37.0`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.37.0)

## 1.36.1-1

- Updated Zigbee2MQTT to version [`1.36.1`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.36.1)

## 1.36.0-1

- Updated Zigbee2MQTT to version [`1.36.0`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.36.0)

## 1.35.3-1

- Updated Zigbee2MQTT to version [`1.35.3`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.35.3)

## 1.35.2-1

- Updated Zigbee2MQTT to version [`1.35.2`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.35.2)

## 1.35.1-1

- Updated Zigbee2MQTT to version [`1.35.1`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.35.1)

## 1.35.0-1

- Updated Zigbee2MQTT to version [`1.35.0`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.35.0)

## 1.34.0-1

- Updated Zigbee2MQTT to version [`1.34.0`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.34.0)

## 1.33.2-1

- Updated Zigbee2MQTT to version [`1.33.2`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.33.2)

## 1.33.1-1

- Updated Zigbee2MQTT to version [`1.33.1`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.33.1)

## 1.33.0-1

- Updated Zigbee2MQTT to version [`1.33.0`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.33.0)

## 1.32.2-1

- Updated Zigbee2MQTT to version [`1.32.2`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.32.2)

## 1.32.1-1

- Updated Zigbee2MQTT to version [`1.32.1`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.32.1)

## 1.32.0-2

- Fix issue with configuration URL

## 1.32.0-1

- Updated Zigbee2MQTT to version [`1.32.0`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.32.0)
- Enable url setting in order to add Visit button in HA UI

## 1.31.2-1

- Updated Zigbee2MQTT to version [`1.31.2`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.31.2)

## 1.31.1-1

- Updated Zigbee2MQTT to version [`1.31.1`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.31.1)

## 1.31.0-1

- Updated Zigbee2MQTT to version [`1.31.0`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.31.0)

## 1.30.4-1

- Updated Zigbee2MQTT to version [`1.30.4`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.30.4)

## 1.30.3-1

- Updated Zigbee2MQTT to version [`1.30.3`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.30.3)

## 1.30.2-1

- Updated Zigbee2MQTT to version [`1.30.2`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.30.2)

## 1.30.1-1

- Updated Zigbee2MQTT to version [`1.30.1`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.30.1)

## 1.30.0-1

- Updated Zigbee2MQTT to version [`1.30.0`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.30.0)

## 1.29.2-1

- Updated Zigbee2MQTT to version [`1.29.2`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.29.2)

## 1.29.1-1

- Updated Zigbee2MQTT to version [`1.29.1`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.29.1)

## 1.29.0-1

- Updated Zigbee2MQTT to version [`1.29.0`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.29.0)

## 1.28.4-1

- Updated Zigbee2MQTT to version [`1.28.4`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.28.4)

## 1.28.3-1

- Updated Zigbee2MQTT to version [`1.28.3`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.28.3)

## 1.28.2-1

- Updated Zigbee2MQTT to version [`1.28.2`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.28.2)

## 1.28.1-1

- Updated Zigbee2MQTT to version [`1.28.1`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.28.1)

## 1.28.0-1

- Updated Zigbee2MQTT to version [`1.28.0`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.28.0)
- Fix `Can't open config file at null/configuration.yaml` error

## 1.27.2-1

- Updated Zigbee2MQTT to version [`1.27.2`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.27.2)

## 1.27.1-1

- Updated Zigbee2MQTT to version [`1.27.1`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.27.1)
- Fix Zigbee2MQTT process being killed instead of stopped when addon is stopped. This prevented the backup on shutdown from happening.

## 1.27.0-1

- Updated Zigbee2MQTT to version [`1.27.0`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.27.0)

## 1.26.0-1

- Updated Zigbee2MQTT to version [`1.26.0`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.26.0)

## 1.25.2-1

- Updated Zigbee2MQTT to version [`1.25.2`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.25.2)

## 1.25.1-2

- Fixes for [s6 v3 update](https://developers.home-assistant.io/blog/2022/05/12/s6-overlay-base-images)
- Pin base image version to 3.14 as 3.15 doesn't work yet

## 1.25.1-1

- Updated Zigbee2MQTT to version [`1.25.1`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.25.1)

## 1.25.0-1

- Updated Zigbee2MQTT to version [`1.25.0`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.25.0)
- ⚠️ **Breaking changes**

  - Most Zigbee2MQTT configuration is now done in Zigbee2MQTT directly
    (either via the UI or by modifying the configuration file, usually
    `/config/zigbee2mqtt/configuration.yaml`, directly).

    As Zigbee2MQTT won't start with an [MQTT server](https://www.zigbee2mqtt.io/guide/configuration/mqtt.html)
    or [serial adapter](https://www.zigbee2mqtt.io/guide/configuration/adapter-settings.html)
    you must configure these through the add-on configuration page before you
    can start Zigbee2MQTT for the first time.

    Existing installations should be able to safely remove the Zigbee2MQTT
    configuration from the add-on configuration as these values should have
    already been persisted to the configuration file.

## 1.24.0-1

- Updated Zigbee2MQTT to version [`1.24.0`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.24.0)

## 1.23.0-1

- Updated Zigbee2MQTT to version [`1.23.0`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.23.0)

## 1.22.2-1

- Updated Zigbee2MQTT to version [`1.22.2`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.22.2)

## 1.22.1-1

- Updated Zigbee2MQTT to version [`1.22.1`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.22.1)

## 1.22.0-3

- Add availability configuration

## 1.22.0-2

- Fix availability configuration

## 1.22.0-1

- Updated Zigbee2MQTT to version [`1.22.0`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.22.0)

## 1.21.2-1

- Updated Zigbee2MQTT to version [`1.21.2`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.21.2)

## 1.21.1-1

- Updated Zigbee2MQTT to version [`1.21.1`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.21.1)

## 1.21.0-4

- Added `advanced.log_output` config option

## 1.21.0-3

- Added support for `humidity_precision` option under `device_options`

## 1.21.0-2

- Added homeassistant_legacy_entity_attributes option

## 1.21.0-1

- Updated Zigbee2MQTT to version [`1.21.0`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.21.0)

## 1.20.0-1

- Updated Zigbee2MQTT to version [`1.20.0`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.20.0)

## 1.19.1-1

- Updated Zigbee2MQTT to version [`1.19.1`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.19.1)

## 1.19.0-1

- Updated Zigbee2MQTT to version [`1.19.0`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.19.0)

## 1.18.3-1

- Updated Zigbee2MQTT to version [`1.18.3`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.18.3)

## 1.18.2-1

- Updated Zigbee2MQTT to version [`1.18.2`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.18.2)

## 1.18.1-2

- Added missing ezsp agapter type for serial

## 1.18.1-1

- Updated Zigbee2MQTT to version [`1.18.1`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.18.1)
- Fix OTA configuration required when starting

## 1.18.0-1

- Updated Zigbee2MQTT to version [`1.18.0`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.18.0)

## 1.17.1-4

- Switched socat from `/share/zigbee2mqtt/ttyZ2M` to `/tmp/ttyZ2M`

## 1.17.1-3

- Added back `transmit_power` to `experimental`

## 1.17.1-2

- Fixes #24 for socat

## 1.17.1-1

- Removed `new_api` option as it's now default
- Removed `transmit_power` from `experimental`
- Added support for `legacy_api` option under `advanced`
- Added support for `ikea_ota_use_test_url` option under `advanced`

## 1.17.1

- Updated Zigbee2MQTT to version [`1.17.1`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.17.1)
- Updated `"auto_uart": true` to use `"uart": true` instead
- Reduced image size - thanks https://github.com/G1K
- Deprecated `devices.js` method for adding support for a new device

## 1.17.0

- Updated Zigbee2MQTT to version [`1.17.0`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.17.0)
- New configuration options
  - `advanced`
    - `adapter_delay`
  - `serial`
    - `adapter: zigate`

## 1.16.2

- Updated Zigbee2MQTT to version [`1.16.2`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.16.2)
- New configuration options
  - `mqtt`
    - `force_disable_retain`
  - `frontend`
    - `host`
- `devices` and `groups` options now accept a comma-separated string of files

## 1.16.1-1

- Allow add-on to start with other mqtt servers not just built in

## 1.16.1

- Updated Zigbee2MQTT to version [`1.16.0`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.16.1)

## 1.16.0

- Updated Zigbee2MQTT to version [`1.16.0`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.16.0)

## 1.15.0-3

- Fixed `external_converters` not working

## 1.15.0-2

- ⚠️ **Breaking changes**
  - `zigbee_shepherd_debug` removed
- Add-on images are now taken from Docker Hub `zigbee2mqtt` [organisation](https://hub.docker.com/orgs/zigbee2mqtt/repositories)
- Changed `mqtt.server`, `mqtt.user`, `mqtt.password` to be optional
- Added support for mqtt auto discovery (server, user, password)
- Removed `pm2`
- Removed `socat.restartdelay` and `socat.initialdelay`
- Unified Dockerfile into a single common file
- ⚠️ Changed `run.sh` and `socat.sh` to use [s6-overlay](https://github.com/just-containers/s6-overlay)
- Version management now only in `config.json`
- Default `data_path` changed from `/share/` to `/config`
- Changed default logging level to `warn`
- Changed version format to `X.X.X-A`

## 1.15.0

- Updated Zigbee2MQTT to version [`1.15.0`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.15.0)
- Added support for a [built-in frontend](https://github.com/Koenkk/zigbee2mqtt/issues/4266) using `ingress`. See Documentation tab for more details.

## 1.14.4.2

- Added readme for Edge version
- Added logo on both Edge and Stable version
- Startup for addon moved from `before` to `application`
- Fixed empty changelog in Edge version
- Fixed add-on crash for starting too early for some users
- Fixed `.hash.json` to get properly generated (`commit #unknown` resolved)

## 1.14.4.1

- ⚠️ **Breaking changes**
  - `availability_blacklist` renamed to `availability_blocklist` in `advanced`
  - `availability_passlist` now required option in `advanced`
  - `ban` renamed to `blocklist`
  - `whitelist` renamed to `passlist`

Change

```
availability_blacklist: []
```

to

```
availability_blocklist: []
availability_passlist: []
```

Remove

```
ban: []
whitelist: []
```

- Added explicit support for `armv7`
- Added new config options from Zigbee2MQTT:

  - `external_converters`
  - `mqtt`
    - `keepalive`
    - `version`
  - `advanced`
    - `adapter_concurrent`
    - `cache_state_persistent`
    - `cache_state_send_on_startup`
    - `device_options`
      - `occupancy_timeout`
      - `temperature_precision`
      - `legacy`
    - `device_options_string`
    - `homeassistant_legacy_triggers`
    - `log_level`
    - `log_rotation`
    - `timestamp_format`
  - `experimental`
    - `output`

- Fixed change log bug for Stable version
- Updated names to reflect Hass.io [rename](https://www.home-assistant.io/blog/2020/01/29/changing-the-home-assistant-brand/) to Home Assistant

## 1.14.4

- Updated Zigbee2MQTT to version [`1.14.4`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.14.4)

## 1.14.3

- Added new config option from Zigbee2MQTT: `adapter` in `serial`
- Updated Zigbee2MQTT to version [`1.14.3`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.14.3)

## 1.14.2

- Updated Zigbee2MQTT to version [`1.14.2`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.14.2)

## 1.14.1

- Updated Zigbee2MQTT to version [`1.14.1`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.14.1)

## 1.14.0

- Updated Zigbee2MQTT to version [`1.14.0`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.14.0)

## 1.13.1

- Added config option `transmit_power` in `experimental`
- Updated Zigbee2MQTT to version [`1.13.1`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.13.1)

## 1.13.0

- Updated Zigbee2MQTT to version [`1.13.0`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.13.0)

## 1.12.2

- Updated Zigbee2MQTT to version [`1.12.2`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.12.2)

## 1.12.1

- Updated Zigbee2MQTT to version [`1.12.1`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.12.1)

## 1.12.0

- Updated Zigbee2MQTT to version [`1.12.0`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.12.0)

## 1.11.0

- Updated Zigbee2MQTT to version [`1.11.0`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.11.0)

## 1.10.1

- Added config options `network_key_string` and `ext_pan_id_string`.

## 1.10.0

- Updated Zigbee2MQTT to version [`1.10.0`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.10.0)

## 1.9.0

- Added config option `zigbee_herdsman_debug` (`zigbee_shepherd_debug` still supported for now)
- Updated Zigbee2MQTT to version [`1.9.0`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.9.0)

## 1.8.0

- Updated Zigbee2MQTT to version [`1.8.0`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.8.0)

## 1.7.1

- Updated Zigbee2MQTT to version [`1.7.1`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.7.1)

## 1.7.0

- ⚠️ **Breaking changes**: You cannot roll back to 1.6 without repairing all your devices
- ⚠️ Added socat support: leave `enabled` set to `false` to disable.
- Updated Zigbee2MQTT to version [`1.7.0`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.7.0)

## 1.6.0

- Update Zigbee2MQTT to [`1.6.0`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.6.0)

## 1.5.1.2

- Create `$DATA_PATH` if it does not already exist
- Fixed [#197](https://github.com/danielwelch/hassio-zigbee2mqtt/issues/197)

## 1.5.1.1

- Added several configuration items:
  - `advanced.availability_blacklist`
  - `ban`
  - `whitelist`
  - `queue` (along with `queue.delay` and `queue.simultaneously`)
  - `mqtt.key`, `mqtt.ca`, `mqtt.cert`
  - `advanced.report`, `advanced.homeassistant_discovery_topic`, `advanced.homeassistant_status_topic`
- Add back `zigbee_shepherd_debug`,`zigbee_shepherd_devices`, and `disable_led`
- Include default network key in default configuration

## 1.5.1

- ⚠️ **Breaking changes**: restructured configuration to more closely mirror Zigbee2MQTT
- Updated Zigbee2MQTT to version [`1.5.1`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.5.1)

## 1.3.0

- Updated Zigbee2MQTT to version [`1.3.0`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.3.0)
- Added new config option from zigbee2mqtt:
  - `homeassistant_discovery_topic`
  - `debounce` (device-specific config)
- Fixed logic bug that prevented configuration from being updated in the add-on ui.

## 1.2.1

- Updated Zigbee2MQTT to version [`1.2.1`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.2.1)
- Use Node.js 10 as base docker image
- Added new config option from Zigbee2MQTT: `report`

## 1.1.1

- Updated Zigbee2MQTT to version [`1.1.1`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.1.1)

## 1.1.0.1

- Added `network_key` to options, defaulting to empty list. If left empty, the option will not be passed to zigbee2mqtt.
- Update README to reflect requirements for `devices` and `network_key` options

## 1.1.0

- Updated Zigbee2MQTT to version [`1.0.1`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.1.0)
- Added new config options from Zigbee2MQTT:
  - `soft_reset_timeout`
  - `last_seen`
  - `elapsed`
  - `network_key`
  - `devices` (device-specific configuration)
- Added `overwrite` option, which can be set to `false` to prevent the add-on from overwriting corresponding fields on startup that are already set in the `configuration.yaml` file.

## 1.0.1

- Updated Zigbee2MQTT to version [`1.0.1`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.0.1)

## 1.0.0

- Updated Zigbee2MQTT to version [`1.0.0`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/1.0.0)
- Added new or changed options for Zigbee2MQTT:
  - `reject_unauthorized`
  - `pan_id`
  - `channel`

## 0.1.6

- Updated Zigbee2MQTT to version [`0.1.6`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/0.1.6)

## 0.1.5.1

- Fixed [#53](https://github.com/danielwelch/hassio-zigbee2mqtt/issues/53) and [#54](https://github.com/danielwelch/hassio-zigbee2mqtt/issues/54), regarding `log_directory` setting
- Fixed README typo regarding `disable_led`. This option is now called `disable_led` in accordance with zigbe22mqtt. Although this was changed in 0.1.3.1, README was not updated to reflect that.

## 0.1.5

- Updated Zigbee2MQTT to version [`0.1.5`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/0.1.5)

## 0.1.3.1

- Added new or changed options for Zigbee2MQTT:
  - `mqtt_client_id`
  - `disable_led` (_renamed from `serial_disable_led`_)
  - `cache_state`
  - `log_directory`
  - `log_level`
  - `rtscts`
  - `zigbee_shepherd_debug`

## 0.1.3

- Updated Zigbee2MQTT to version [`0.1.3`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/0.1.3)

## 0.1.2

- Updated Zigbee2MQTT to version [`0.1.2`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/0.1.2)

## 0.1.1

- Switch the Edge and Stable `Dockerfiles` so they're actually correct
- Download release archives instead of git cloning the specific branch
- Updated Zigbee2MQTT to version [`0.1.1`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/0.1.1)

## 0.1.0

- First versioned release of the add-on
- Updated Zigbee2MQTT to version [`0.1.0`](https://github.com/Koenkk/zigbee2mqtt/releases/tag/0.1.0)
