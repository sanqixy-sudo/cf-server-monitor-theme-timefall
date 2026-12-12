import test from "node:test";
import assert from "node:assert/strict";
import { convert, cfCards, cfSeries, mergeSamples } from "../src/cf-data.ts";

test("fresh records, partial reports and out-of-order samples", () => {
  const now = Date.now(), row = { id: "a", name: "A", timestamp: now, disk_total: 1024 };
  assert.equal(convert(row, {}, "a", now).online, false);
  mergeSamples(row, [{ts:now, metrics:{cpu:33,ip_v6:"1",name:"ignored"}},{ts:now+1,payload:{ram_used:44}},
    {ts:now-1,data:{cpu:77}}]);
  const {node,record,online}=convert(row,{},"a",now+1);
  assert.equal(node.name,"A");
  assert.equal(record.cpu.usage,33);
  assert.equal(node.disk_total,1024**3);
  assert.equal(record.ram.used,44*1024**2);
  assert.equal(node.reachable,"IPv6");
  assert.equal(online,true);
  assert.equal(convert(row,{},"a",now+300001).online,false);
});
test("card and history use three-state probes and custom labels", () => {
  const row={ping:[{ct:0,cu:false,cm:null}], loss:[{ct:0,cu:false,cm:100}]};
  assert.deepEqual(cfCards(row,{}),[]);
  assert.deepEqual(cfCards(row,{show_three_net_details:true,custom_ct_name:"上海"}),[
    {label:"上海",ms:0,loss:0},{label:"China Mobile",ms:null,loss:100}]);
  const series=cfSeries([{timestamp:Date.now(),ping_ct:0,ping_cu:false,ping_cm:null,ping_node_1:40,disk:{read_bps:9}}],{node_1_name:"NS"});
  assert.deepEqual(series.ping.map(p=>p.value),[0,-1,40]);
  assert.equal(series.tasks.at(-1).name,"NS");
  assert.equal(series.records[0].ioRead,9);
});
test("traffic, billing and public exposure settings", () => {
  const row={price:"-1",traffic_limit:"1TB",ip_v4:"1",net_tx_monthly:90,net_rx_monthly:28,traffic_calc_type:"ul",expire_date:"2030-01-01"};
  const a=convert(row,{},"1").node;
  assert.equal(a.priceLabel,"Free");
  assert.equal(a.ipv4,undefined);
  assert.equal(a.traffic_limit,1024**4);
  assert.equal(a.traffic_limit_type,"up");
  assert.equal(a.month.tx,90);
  const b=convert(row,{show_tf:false,show_expire:false,show_price:false},"1").node;
  assert.equal(b.traffic_limit,0);
  assert.equal(b.expired_at,"");
  assert.equal(b.priceLabel,"");
});
