import test from "node:test";
import assert from "node:assert/strict";

import { createTemplateGuide, normalizeTour } from "./index.js";

const places = {
  palace: {
    name: "故宫博物院",
    type: "风景名胜;文化古迹",
    address: "北京市东城区景山前街4号"
  },
  westLake: {
    name: "西湖",
    type: "风景名胜;湖泊",
    address: "杭州市西湖区龙井路1号"
  },
  wangfujing: {
    name: "王府井步行街",
    type: "购物服务;特色街区",
    address: "北京市东城区王府井大街"
  }
};

const genericTitles = new Set(["入口总览", "核心看点", "细节观察", "收尾视角"]);

test("popular fallback guides use place-specific stops instead of generic route cards", () => {
  const palace = createTemplateGuide({ place: places.palace, city: "北京市", district: "东城区" });
  const westLake = createTemplateGuide({ place: places.westLake, city: "杭州市", district: "西湖区" });
  const wangfujing = createTemplateGuide({ place: places.wangfujing, city: "北京市", district: "东城区" });

  assert.deepEqual(
    palace.stops.map((stop) => stop.title),
    ["午门前广场", "太和殿丹陛", "乾清宫前", "御花园", "神武门回望"]
  );
  assert.deepEqual(
    westLake.stops.map((stop) => stop.title),
    ["断桥白堤入口", "平湖秋月", "苏堤春晓", "雷峰塔远眺", "湖滨收尾"]
  );
  assert.deepEqual(
    wangfujing.stops.map((stop) => stop.title),
    ["南口步行街入口", "北京市百货大楼前", "王府井小吃街口", "王府井天主堂前"]
  );

  const allTitles = [...palace.stops, ...westLake.stops, ...wangfujing.stops].map((stop) => stop.title);
  assert.equal(allTitles.some((title) => genericTitles.has(title)), false);
});

test("normalization rejects low-specificity AI routes and falls back to the matching landmark route", () => {
  const normalized = normalizeTour(
    {
      title: "故宫博物院顺序游览路线",
      intro: "走吧。",
      stops: [
        {
          order: 1,
          title: "入口总览",
          tag: "总览",
          duration: "建议停留 2 分钟",
          action: "先看入口。",
          image: { kind: "entrance", caption: "示意参考图，非现场照片：入口" },
          narration: "这里是入口。",
          lookFor: "入口标识",
          tip: "注意人流。"
        },
        {
          order: 2,
          title: "核心看点",
          tag: "核心看点",
          duration: "建议停留 3 分钟",
          action: "往前走。",
          image: { kind: "heritage", caption: "示意参考图，非现场照片：主景" },
          narration: "这里是核心。",
          lookFor: "主景",
          tip: "别挡路。"
        },
        {
          order: 3,
          title: "细节观察",
          tag: "细节观察",
          duration: "建议停留 3 分钟",
          action: "靠近看。",
          image: { kind: "detail", caption: "示意参考图，非现场照片：细节" },
          narration: "这里有细节。",
          lookFor: "细节",
          tip: "慢慢看。"
        }
      ],
      closing: "结束。"
    },
    { place: places.palace, city: "北京市", district: "东城区" }
  );

  assert.deepEqual(
    normalized.stops.map((stop) => stop.title),
    ["午门前广场", "太和殿丹陛", "乾清宫前", "御花园", "神武门回望"]
  );
});
