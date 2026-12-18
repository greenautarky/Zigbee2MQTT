# GreenAutarky armv7 self-build — maintenance notes

**Why this fork exists and what to watch when bumping Zigbee2MQTT for the
iHost (armv7) fleet.** Read this before changing the version pin.

## The core reason we self-build

Upstream `zigbee2mqtt/hassio-zigbee2mqtt` **dropped the 32-bit builds
(armv7 / armhf / i386) after `2.6.3-1`**. There is no upstream armv7 image for
any later tag — verified 2026-07-16:

```
docker manifest inspect ghcr.io/zigbee2mqtt/zigbee2mqtt-armv7:2.7.0   -> missing
docker manifest inspect ghcr.io/zigbee2mqtt/zigbee2mqtt-armv7:2.9.0   -> missing
docker manifest inspect ghcr.io/zigbee2mqtt/zigbee2mqtt-armv7:2.12.0  -> missing
docker manifest inspect ghcr.io/zigbee2mqtt/zigbee2mqtt-armv7:2.12.1  -> missing
ghcr.io/zigbee2mqtt/zigbee2mqtt-armv7:2.6.3-1                         -> EXISTS (last one)
```

The iHost (Rockchip) is **armv7**, so from 2.7 onward the fleet can only get a
newer Z2M if **we build it ourselves**. That is what this fork does.

## What the self-build is

- Branch: **`ga-build/z2m-2.12.1-armv7`** (build config lives here).
- `common/Dockerfile`, `common/build.yaml`, `.github/workflows/publish.yaml`
  — a trimmed copy of the upstream add-on build, extended for armv7.
- CI publishes `ghcr.io/greenautarky/ga_zigbee2mqtt-{arch}:{version}` for
  **aarch64, amd64, armv7**. Version comes from `zigbee2mqtt/config.json`.
- armv7 builds via **qemu-arm emulation** on a normal `ubuntu-latest` runner
  (native arm64 runner for aarch64; qemu of *arm64* SIGILLs, qemu of *arm32*
  is stable — see the matrix comments in `publish.yaml`).
- armv7 base image is our one divergence: **`armv7-base:3.21`** (Node 22).
  Home Assistant stopped rebuilding the armv7 base images in 2025-11, so since
  2.12.1-5 (released as 2.12.1-6) `common/Dockerfile` runs `apk upgrade` and replaces `tempio` itself.
  Bump `TEMPIO_VERSION` (and its three sha256 values) when upstream releases.
  aarch64/amd64 track upstream's `3.22`. Keep these in lockstep on every bump;
  only move armv7 off 3.21 after a green armv7 CI run.

The **build** of 2.12.1 for armv7 succeeds, and so does the runtime — see below.

## ✅ Runtime status on armv7 — PROVEN WORKING (2.12.1-3, 2026-07-16)

`ga_zigbee2mqtt-armv7:2.12.1-3` was updated onto a real armv7 canary
(KIB-SON-00000049) **via the Supervisor path** (`ha store reload` + `ha addons
update`) and ran completely clean:

- `ha addons update` finished in ~1m39s; the addon came up **healthy in ~34s**.
- Startup log: ember coordinator up (`[STACK STATUS] Network up`, firmware
  `8.0.2 [GA]`), `zigbee-herdsman started (resumed)`, `Connected to MQTT server`,
  **`Started frontend on port 8099`**, and **both paired Zigbee devices reported
  live** (a Sonoff TRVZB with its full heating schedule + a temp/humidity
  sensor, battery 100%).
- **RestartCount=0, health=healthy for 10+ min** — no crash-loop, zero real
  errors/warnings in the log. Config migrated v4→v5 cleanly
  (`migration-4-to-5.log`: "Migrated settings to version 5").

So **2.12.x runs fine on armv7**. The earlier "runtime blocker" was a false
alarm from an invalid test method (next section) plus the config-v5 trap. The
clean 2.12.1-3 build (compile-cache bake removed) is the version to ship. The
earlier data point stands too: 2.12.1-1 ran on K0 (2026-07-07) via the same
Supervisor path with paired devices.

### ⚠️ Standalone `docker run` is NOT a valid way to test this add-on

Hand-running the image outside the Supervisor lifecycle **cannot** exercise
Z2M: the HA add-on `cont-init` reads its config (`data_path`, mqtt binding, …)
from the **Supervisor API**, and a standalone container is refused:

```
ERROR: Unable to access the API, forbidden
ERROR: Failed to get addon config from Supervisor API
FATAL: Please set a value for the 'data_path' option.
```

The `SUPERVISOR_TOKEN` only authorises API calls from the container Supervisor
itself started; a hand-launched container gets `forbidden` and the entrypoint
FATALs before Z2M starts. So any "it never binds :8099 standalone" result says
nothing about Z2M on armv7 — it never got to run. **Only the Supervisor path
(`ha addons update`/install to the pinned version) is a valid test.**

### How to actually settle it (recommended next step)

1. Rebuild a **compile-cache-free** `2.12.1-3` (drop the warm-up bake — it is
   unproven and the prime suspect for any -2 regression; keep only the raised
   `--start-period`).
2. Pin the store (`vibe_addons/zigbee2mqtt`) to it and `ha addons update
   99f1cad4_ga_zigbee2mqtt` on ONE armv7 canary.
3. Judge health via the **Supervisor** (`ha addons info … state`, health-check),
   not a hand-run container. Mind the config-v5 trap when rolling back.

## 🪤 Config-migration trap — do NOT point 2.12.x at a 2.6.3-1 data dir

Z2M **migrates `configuration.yaml` from v4 → v5 on first 2.12 start**, very
early (before the frontend, so it happens even during the hang above). Once the
file is v5, **2.6.3-1 refuses to start**:

```
Error: Your configuration.yaml has an unsupported version 5, expected one of undefined,2,3,4.
```

This bit us: the blocker test ran 2.12.1 against the live addon's shared data
dir, silently upgraded the config to v5, and the 2.6.3-1 addon then crash-looped
(`Exited (1)`).

**Rollback:** Z2M writes `configuration_backup_v<old>.yaml` next to the config
before migrating. Restore it:

```sh
D=/mnt/data/supervisor/homeassistant/zigbee2mqtt   # z2m data dir on the iHost
cp "$D/configuration.yaml" "$D/configuration.yaml.v5-saved"   # keep the v5 aside
cp "$D/configuration_backup_v4.yaml" "$D/configuration.yaml"  # back to v4
ha addons restart 99f1cad4_ga_zigbee2mqtt
```

**Rule:** never test a newer Z2M against a data dir you intend to keep on
2.6.3-1. Use a throwaway `ZIGBEE2MQTT_DATA` dir, or expect to roll the config
back.

## How to bump the version (checklist)

1. Set the new version in `zigbee2mqtt/config.json` (`"version": "<x.y.z-N>"`).
2. If Z2M bumped its Alpine/Node base, update `common/build.yaml`
   (aarch64/amd64 → upstream's tag; **leave armv7 on the proven base**, move it
   only after a green armv7 CI run).
3. Push to `master` or a `ga-build/**` branch → CI builds+pushes all three
   arches to `ghcr.io/greenautarky/ga_zigbee2mqtt-{arch}:{version}`.
4. **Before rolling armv7:** update ONE armv7 canary via the **Supervisor path**
   (`ha addons update 99f1cad4_ga_zigbee2mqtt`) and judge health via `ha addons
   info … state` + the Supervisor health-check. Do NOT rely on a standalone
   `docker run` — it cannot authenticate to the Supervisor API and never runs
   Z2M (see the runtime-status section). aarch64/amd64 skip this gate.
5. Roll via the add-on store pin (`vibe_addons` in `ha-operating-system`) — the
   iHost addon slug is `99f1cad4_ga_zigbee2mqtt`.

## 2.14.4-1 candidate (2026-12-18, Odoo #2379) — what changed for armv7

- Z2M 2.14.4 builds with **TypeScript 7** (native `tsc`, delivered as the OPTIONAL package
  `@typescript/typescript-linux-arm` on armv7). The build-stage `pnpm install` therefore no
  longer uses `--no-optional` (upstream dropped it too). The `--prod` install keeps it.
- armv7 stays on **armv7-base:3.21 (Node 22.23.5)**. Alpine 3.21 reached end of support on
  **2026-11-01** (alpinelinux.org/releases.json), so it gets no further package fixes;
  `armv7-base:3.22` exists (Node 22.24.0, supported until 2027-05-01) and is the next step,
  to be taken only after a green armv7 CI run and a canary. `armv7-base:3.23/3.24` do not exist.
- Node floor for CVE-2026-111497 (Brotli decoder, fixed in 22.23.4 / 24.22.1) is enforced in
  `common/Dockerfile` per arch; the build fails if Alpine cannot supply it.
- **Deprecation (upstream, 2.14.3):** 32-bit support ends when Node 22 reaches end of life
  (April 2027); Node 24 has no official 32-bit builds. 2.14.x is the last Z2M line we can rely on
  for armv7. Plan the iHost/armv7 answer before then (own Node build, or retire armv7 Z2M).
- The herdsman patch (#1221) pins **zigbee-herdsman 11.3.0** now. A new herdsman = a new review.

## Current state (2026-07-16)

| arch | Z2M version | notes |
|------|-------------|-------|
| armv7 (iHost) | **2.12.1-3** ✅ | rolled to ALL 7 canaries (K0/K6/K7/K10/K17/K49/K31), all healthy, RestartCount 0; K0+K49 have real paired Zigbee devices (all online). ~34s to healthy vs 180s grace. Store (vibe_addons#63) + baked pin (addon-images.json / haos#207) bumped. K31 was recovered via the serial console (register-guard race; power-cycled to clear it — A16 port 13 IS the iHost USB power and can be switched, see GA notes). |
| aarch64 / amd64 | free to move | not affected by the armv7 question. |

## The `NODE_COMPILE_CACHE` warm-up bake — removed in 2.12.1-3

`common/Dockerfile` in **2.12.1-2** set `NODE_COMPILE_CACHE` and ran a build-time
`node index.js` warm-up to bake a V8 bytecode cache (faster startup). It was
never validly tested on armv7 and was **removed in 2.12.1-3**, which then ran
clean — so the clean build is the shippable one. If you re-add a compile-cache
later, prove it via the Supervisor path (`ha addons update` on one armv7 canary),
never a standalone `docker run`, and confirm it *helps* startup without hurting.
