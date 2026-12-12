import { iso, live, machine, num, str } from "./bridge.ts";
import type { Row, Sample, Series } from "./bridge.ts";

const MB = 1024 ** 2;
const fields = ["ct", "cu", "cm", "bd", "node_1", "node_2", "node_3", "node_4"];
function label(config: Row, key: string, index: number) {
  return str(config[index < 4 ? "custom_" + key + "_name" : key + "_name"])
    || ["China Telecom", "China Unicom", "China Mobile", "BGP"][index] || "Node " + (index - 3);
}
export function cfCards(row: Row, config: Row): Sample[] {
  if (config.show_three_net_details !== true || !row.ping?.length) return [];
  const results: Sample[] = [];
  fields.forEach((key, i) => {
    const last = row.ping.at(-1)?.[key], loss = row.loss?.at(-1)?.[key];
    if (last === undefined || last === false || loss === false) return;
    results.push({ label: label(config, key, i), ms: last === null ? null : num(last),
      loss: loss == null ? null : num(loss) });
  });
  return results.slice(0, 3);
}

function gpus(value: unknown) {
  try {
    const entries = typeof value === "string" ? JSON.parse(value) : value;
    return Array.isArray(entries) ? entries.map(item => str(item?.name)).filter(Boolean).join(", ") : "";
  } catch { return ""; }
}
function limit(value: unknown) {
  const parts = str(value).match(/^([\d.]+)\s*([kmgtp]?)i?b?$/i);
  return parts ? num(parts[1]) * 1024 ** (" kmgtp".indexOf((parts[2] || "g").toLowerCase())) : 0;
}
export function convert(row: Row, config: Row, uuid: string, now = Date.now()) {
  const time = num(row.last_updated ?? (row.cpu != null ? row.timestamp : 0));
  const boot = num(row.boot_time);
  const showTraffic = config.show_tf !== false;
  const node = machine(row, {
    uuid, publicNode: String(row.is_hidden ?? "0") !== "1",
    region: str(row.region), group: str(row.server_group), weight: num(row.sort_order),
    cpu_name: str(row.cpu_info), gpu_name: gpus(row.gpu_info), kernel_version: str(row.kernel_version),
    virtualization: str(row.virtualization ?? row.virt),
    mem_total: num(row.ram_total) * MB, disk_total: num(row.disk_total) * MB, swap_total: num(row.swap_total) * MB,
    price: config.show_price === false ? 0 : num(row.price),
    ...(config.show_price === false ? { priceLabel: "" } : {}),
    auto_renewal: String(row.auto_renewal) === "1", expired_at: config.show_expire === false ? "" : str(row.expire_date),
    traffic_limit: showTraffic ? limit(row.traffic_limit) : 0,
    traffic_limit_type: row.traffic_calc_type === "dl" ? "down" : row.traffic_calc_type === "ul" ? "up"
      : row.traffic_calc_type === "max" ? "max" : "sum",
    month: showTraffic && limit(row.traffic_limit) > 0 ? { tx: num(row.net_tx_monthly), rx: num(row.net_rx_monthly), reset: num(row.reset_day), base: 1024 } : undefined,
    reachable: [String(row.ip_v4) === "1" && "IPv4", String(row.ip_v6) === "1" && "IPv6"].filter(Boolean).join(" / "),
  });
  const record = live({
    cpu: row.cpu, mem_used: num(row.ram_used) * MB, swap_used: num(row.swap_used) * MB, disk_used: num(row.disk_used) * MB,
    load: row.load_avg, tcp: row.tcp_conn, udp: row.udp_conn, procs: row.processes,
    net_rx: row.net_in_speed, net_tx: row.net_out_speed, total_rx: row.net_rx, total_tx: row.net_tx,
    uptime: boot ? Math.max(0, Math.floor((now - (boot < 1e11 ? boot * 1000 : boot)) / 1000)) : 0,
  }, time);
  return { node, record, online: time > 0 && now - time < 300000 };
}

const mutable = new Set(("cpu ram_used ram_total swap_used swap_total disk_used disk_total disk load_avg tcp_conn udp_conn processes " +
  "net_in_speed net_out_speed net_rx net_tx net_rx_monthly net_tx_monthly boot_time gpu_info cpu_info cpu_cores arch os kernel_version ip_v4 ip_v6").split(" "));
for (const key of fields) { mutable.add("ping_" + key); mutable.add("loss_" + key); }

export function mergeSamples(row: Row, samples: Row[]) {
  for (const sample of samples) {
    const time = num(sample.ts);
    if (!time || time < num(row.last_updated)) continue;
    const data = sample.data ?? sample.payload ?? sample.metrics;
    if (!data) continue;
    for (const key of Object.keys(data)) if (mutable.has(key) && data[key] !== undefined) row[key] = data[key];
    row.last_updated = time;
    for (const field of ["ping", "loss"]) {
      if (!row[field]?.length || !fields.some(key => field + "_" + key in data)) continue;
      const next = { ...row[field].at(-1), ts: time };
      for (const key of fields) if (field + "_" + key in data) next[key] = data[field + "_" + key];
      row[field] = [...row[field].slice(-19), next];
    }
  }
}
const mb = (value: unknown) => value == null ? null : num(value) * MB;
export function cfSeries(rows: Row[], config: Row): Series {
  const series: Series = { records: [], ping: [], tasks: [] };
  const seen = new Set<number>();
  for (const r of rows) {
    const time = iso(num(r.timestamp));
    if (!time) continue;
    const load = str(r.load_avg).split(/[,\s]+/).map(Number);
    series.records.push({
      time, cpu: r.cpu, ram: mb(r.ram_used), swap: mb(r.swap_used), disk: mb(r.disk_used),
      load: r.load_avg ? load[0] : null, load5: load[1], load15: load[2],
      connections: r.tcp_conn, connections_udp: r.udp_conn, process: r.processes,
      net_in: r.net_in_speed, net_out: r.net_out_speed,
      ...(r.disk && Object.values(r.disk).some(v => num(v) > 0) ? { ioRead: r.disk.read_bps, ioWrite: r.disk.write_bps } : {}),
    });
    fields.forEach((key, i) => {
      const value = r["ping_" + key], loss = r["loss_" + key];
      if (value === false || value === undefined) return;
      if (!seen.has(i)) {
        series.tasks.push({ id: i + 1, name: label(config, key, i) });
        seen.add(i);
      }
      series.ping.push({ task_id: i + 1, time, value: value === null ? -1 : num(value),
        loss: loss === false || loss == null ? undefined : num(loss) });
    });
  }
  return series;
}
