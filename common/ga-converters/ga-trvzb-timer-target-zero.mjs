// GA-MANAGED external converter — installed by the GreenAutarky Zigbee2MQTT add-on
// (common/rootfs/docker-entrypoint.sh). The add-on refreshes this file on every start
// as long as this marker line is present; delete the marker to keep a local edit.
//
// Why (Odoo #2121): the SONOFF TRVZB reports temporaryModeTemp = 0 when no timer-mode
// target temperature is set, and zigbee-herdsman-converters <= 26.76.0 (the version our
// pinned Zigbee2MQTT 2.12.1 locks) publishes it as `timer_mode_target_temp: 0` in EVERY
// state payload. Home Assistant's MQTT number entity for that property is declared
// 4..35 and rejects 0 ("Invalid value for number.<id>_timer_mode_target_temp: 0 (range
// 4.0 - 35.0)") - about 6 errors/min per TRVZB, which drowns real errors in the log.
// Upstream fixed this later (zhc 26.9x-26.100, koenkk/zigbee-herdsman-converters#12847:
// the value 0 is dropped); this file achieves the same without bumping Zigbee2MQTT, and
// additionally clears a 0 already sitting in the state cache (null, see below).
//
// This definition IS the built-in TRVZB one (read from zhc's own devices/sonoff module,
// so it follows whatever zhc version is locked) with ONE change: every fromZigbee
// converter publishes `timer_mode_target_temp` as null instead of 0 (see below). The
// model, exposes, toZigbee and configure stay the built-in ones, so the HA entities,
// their unique ids and the boost/timer write path are unchanged. A real timer target
// (4..35 degC) is published as before. If the built-in definition cannot be found the
// module throws, which Zigbee2MQTT logs at load time, and the built-in TRVZB definition
// stays in force.
import sonoff from "zigbee-herdsman-converters/devices/sonoff";

const PROP = "timer_mode_target_temp";

// 0 means "no timer target set". Publish it as null (HA's MQTT number renders null as
// "None" = unknown, no range check), never as 0. Zigbee2MQTT merges every payload into a
// per-device state cache that survives restarts, so a 0 cached by the unpatched converter
// would keep being republished in every payload forever: when ANY converter result for
// the device is published while the cache still holds 0, overwrite it with null as well.
// Other properties pass through untouched; a real target (4..35 degC) is published as is.
function nullZeroTarget(converter) {
    const convert = converter.convert;
    if (typeof convert !== "function") return converter;
    return {
        ...converter,
        convert: (...args) => {
            const result = convert(...args);
            if (!result || typeof result !== "object") return result;
            if (result[PROP] === 0 || (!(PROP in result) && args[4]?.state?.[PROP] === 0)) {
                return { ...result, [PROP]: null };
            }
            return result;
        },
    };
}

const wrapAll = (list) => list.map(nullZeroTarget);

const builtin = (sonoff.definitions ?? sonoff.default?.definitions ?? []).find(
    (d) => Array.isArray(d.zigbeeModel) && d.zigbeeModel.includes("TRVZB"),
);

if (!builtin) throw new Error("GA converter ga-trvzb-timer-target-zero: built-in TRVZB definition not found in zigbee-herdsman-converters");

export default {
    ...builtin,
    fromZigbee: wrapAll(builtin.fromZigbee ?? []),
    extend: (builtin.extend ?? []).map((ext) => (ext.fromZigbee ? { ...ext, fromZigbee: wrapAll(ext.fromZigbee) } : ext)),
};
