// Odoo #2121: SONOFF TRVZB timer_mode_target_temp. Drives the REAL fromZigbee converters
// of the resolved TRVZB definition with ZCL attribute reports (the way Zigbee2MQTT does)
// and asserts what would be published. Run by run.sh with the LIVE converter staged;
// GA_SKIP_CONVERTERS=1 runs it WITHOUT (red proof: the 0 is published, test must fail).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import zhc from "zigbee-herdsman-converters";

const STAGE = process.env.GA_STAGE;
const SKIP = process.env.GA_SKIP_CONVERTERS === "1";
const dev = { modelID: "TRVZB", manufacturerName: "SONOFF", type: "EndDevice", endpoints: [], getEndpoint: () => undefined, ieeeAddr: "0x0000000000000000" };

if (!SKIP) {
    const f = path.join(STAGE, "ga-trvzb-timer-target-zero.mjs");
    assert.ok(fs.existsSync(f), "converter not staged");
    zhc.addExternalDefinition((await import(f)).default);
}
const def = await zhc.findByDevice(dev);

// Run every fromZigbee converter of the definition over one report; merge what they publish.
function publish(data, state = {}) {
    const msg = {
        type: "attributeReport",
        cluster: "customSonoffTrvzb",
        data,
        endpoint: { ID: 1, getDevice: () => dev },
        device: dev,
        meta: { zclTransactionSequenceNumber: 1 },
        linkquality: 100,
    };
    const out = {};
    let n = 0;
    for (const c of def.fromZigbee) {
        const types = Array.isArray(c.type) ? c.type : [c.type];
        if (c.cluster !== "customSonoffTrvzb" || !types.includes("attributeReport")) continue;
        n++;
        Object.assign(out, c.convert(def, msg, () => {}, {}, { device: dev, state, logger: console }) ?? {});
    }
    assert.ok(n > 0, "no customSonoffTrvzb converter inspected (fail closed)");
    return out;
}

// zhc >= 26.9x (locked by Zigbee2MQTT 2.14.x) drops the 0 itself (property absent); with the GA
// converter it is null. Either is fine for Home Assistant. 0 must never be published.
const NO_TARGET = (v) => v === null || v === undefined;

test("TRVZB temporaryModeTemp=0 (no timer target) is never published as 0", () => {
    const out = publish({ temporaryModeTemp: 0 });
    assert.ok(NO_TARGET(out.timer_mode_target_temp), `published ${JSON.stringify(out)}`);
});

test("a stale 0 in the state cache is overwritten by the next report of ANY attribute", () => {
    const out = publish({ temporaryModeTime: 600 }, { timer_mode_target_temp: 0 });
    assert.strictEqual(out.timer_mode_target_temp, null, `published ${JSON.stringify(out)}`);
});

test("a cached non-zero target is not touched by an unrelated report", () => {
    const out = publish({ temporaryModeTime: 600 }, { timer_mode_target_temp: 21.5 });
    assert.ok(!("timer_mode_target_temp" in out), `published ${JSON.stringify(out)}`);
});

test("TRVZB temporaryModeTemp=2150 (21.5 degC) IS published (timer target still works)", () => {
    assert.equal(publish({ temporaryModeTemp: 2150 }).timer_mode_target_temp, 21.5);
});

test("a report that carries 0 next to other attributes keeps the others", () => {
    const out = publish({ temporaryModeTemp: 0, temporaryModeTime: 600 });
    assert.ok(NO_TARGET(out.timer_mode_target_temp), `published ${JSON.stringify(out)}`);
    assert.equal(out.temporary_mode_duration, 10);
});

test("timer_mode_target_temp stays exposed 4..35 (HA entity / write path unchanged)", () => {
    const ex = typeof def.exposes === "function" ? def.exposes(dev, {}) : def.exposes;
    const e = ex.find((x) => x.property === "timer_mode_target_temp");
    assert.ok(e, "expose lost");
    assert.equal(e.value_min, 4);
    assert.equal(e.value_max, 35);
    assert.ok(def.toZigbee.some((c) => (c.key ?? []).includes("timer_mode_target_temp")), "write converter lost");
});
