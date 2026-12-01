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
// Upstream fixed this later (zhc ~26.9x-26.100, koenkk/zigbee-herdsman-converters#12847:
// the value 0 is dropped); this file backports exactly that behaviour without bumping
// Zigbee2MQTT.
//
// This definition IS the built-in TRVZB one (read from zhc's own devices/sonoff module,
// so it follows whatever zhc version is locked) with ONE change: every fromZigbee
// converter drops `timer_mode_target_temp` from its result when the value is 0. The
// model, exposes, toZigbee and configure stay the built-in ones, so the HA entities,
// their unique ids and the boost/timer write path are unchanged. A real timer target
// (4..35 degC) is published as before. If the built-in definition cannot be found the
// module throws, which Zigbee2MQTT logs at load time, and the built-in TRVZB definition
// stays in force.
import sonoff from "zigbee-herdsman-converters/devices/sonoff";

const PROP = "timer_mode_target_temp";

// Drop PROP when it is the "no target set" value 0; other properties pass through.
function dropZeroTarget(converter) {
    const convert = converter.convert;
    if (typeof convert !== "function") return converter;
    return {
        ...converter,
        convert: (...args) => {
            const result = convert(...args);
            if (result && typeof result === "object" && result[PROP] === 0) {
                const { [PROP]: _dropped, ...rest } = result;
                return Object.keys(rest).length > 0 ? rest : undefined;
            }
            return result;
        },
    };
}

const wrapAll = (list) => list.map(dropZeroTarget);

const builtin = (sonoff.definitions ?? sonoff.default?.definitions ?? []).find(
    (d) => Array.isArray(d.zigbeeModel) && d.zigbeeModel.includes("TRVZB"),
);

if (!builtin) throw new Error("GA converter ga-trvzb-timer-target-zero: built-in TRVZB definition not found in zigbee-herdsman-converters");

export default {
    ...builtin,
    fromZigbee: wrapAll(builtin.fromZigbee ?? []),
    extend: (builtin.extend ?? []).map((ext) => (ext.fromZigbee ? { ...ext, fromZigbee: wrapAll(ext.fromZigbee) } : ext)),
};
