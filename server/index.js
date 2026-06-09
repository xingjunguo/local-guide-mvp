import "dotenv/config";
import express from "express";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const app = express();
const port = Number(process.env.PORT || 8787);
const serverDir = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(serverDir, "..", "dist");
const indexHtmlPath = path.join(distDir, "index.html");
const amapKey = process.env.AMAP_WEB_SERVICE_KEY;
const deepSeekKey = process.env.DEEPSEEK_API_KEY;
const deepSeekModel = process.env.DEEPSEEK_MODEL || "deepseek-v4-flash";
const openAiKey = process.env.OPENAI_API_KEY;
const openAiModel = process.env.OPENAI_MODEL || "gpt-4.1-mini";
const enableRealImages = process.env.ENABLE_REAL_IMAGES !== "false";

const guideCache = new Map();
const imageCache = new Map();
const CACHE_TTL_MS = 1000 * 60 * 60 * 6;
const IMAGE_CACHE_TTL_MS = 1000 * 60 * 60 * 24;
const genericStopTitles = new Set(["入口总览", "核心看点", "细节观察", "收尾视角", "收尾", "总览"]);

const localImageCatalog = {
  "故宫博物院": [
    {
      url: "https://upload.wikimedia.org/wikipedia/commons/1/15/The_Forbidden_City%2C_Beijing%2C_China_%28%E6%95%85%E5%AE%AB%E5%8D%9A%E7%89%A9%E9%99%A2%29.jpg",
      caption: "实景参考图：故宫博物院建筑群视角",
      credit: "Chaimaa Lkhaili",
      license: "CC BY-SA 4.0",
      pageUrl: "https://commons.wikimedia.org/wiki/File:The_Forbidden_City,_Beijing,_China_(%E6%95%85%E5%AE%AB%E5%8D%9A%E7%89%A9%E9%99%A2).jpg"
    }
  ],
  "景山公园": [
    {
      url: "https://upload.wikimedia.org/wikipedia/commons/thumb/9/9c/Jingshan_from_the_southwest_%2820211107141052%29.jpg/960px-Jingshan_from_the_southwest_%2820211107141052%29.jpg",
      caption: "实景参考图：景山公园西南视角",
      credit: "N509FZ",
      license: "CC BY-SA 4.0",
      pageUrl: "https://commons.wikimedia.org/wiki/File:Jingshan_from_the_southwest_(20211107141052).jpg"
    },
    {
      url: "https://upload.wikimedia.org/wikipedia/commons/thumb/2/2e/Jingshan_Park_%E6%99%AF%E5%B1%B1%E5%85%AC%E5%9B%AD_-_panoramio.jpg/960px-Jingshan_Park_%E6%99%AF%E5%B1%B1%E5%85%AC%E5%9B%AD_-_panoramio.jpg",
      caption: "实景参考图：景山公园园内视角",
      credit: "fortheworld",
      license: "CC BY-SA 3.0",
      pageUrl: "https://commons.wikimedia.org/wiki/File:Jingshan_Park_%E6%99%AF%E5%B1%B1%E5%85%AC%E5%9B%AD_-_panoramio.jpg"
    }
  ],
  "王府井步行街": [
    {
      url: "https://upload.wikimedia.org/wikipedia/commons/thumb/f/ff/%E7%8E%8B%E5%BA%9C%E4%BA%95%E6%AD%A5%E8%A1%8C%E8%A1%97_-_panoramio.jpg/960px-%E7%8E%8B%E5%BA%9C%E4%BA%95%E6%AD%A5%E8%A1%8C%E8%A1%97_-_panoramio.jpg",
      caption: "实景参考图：王府井步行街街景",
      credit: "caoyadong",
      license: "CC BY-SA 3.0",
      pageUrl: "https://commons.wikimedia.org/wiki/File:%E7%8E%8B%E5%BA%9C%E4%BA%95%E6%AD%A5%E8%A1%8C%E8%A1%97_-_panoramio.jpg"
    },
    {
      url: "https://upload.wikimedia.org/wikipedia/commons/thumb/c/c1/Wanfunjing_Road1.jpg/960px-Wanfunjing_Road1.jpg",
      caption: "实景参考图：王府井道路视角",
      credit: "高晶 at Chinese Wikipedia",
      license: "Public domain",
      pageUrl: "https://commons.wikimedia.org/wiki/File:Wanfunjing_Road1.jpg"
    }
  ]
};

const landmarkGuideCatalog = {
  "故宫博物院": {
    title: "故宫博物院中轴精华路线",
    intro:
      "来啦，我们从午门开始按中轴线往里走。故宫别急着一口气刷完，先把“皇城大片”的镜头顺序排好，眼睛负责看，脑子负责哇。",
    closing: "从神武门回望这一趟，故宫的礼制、尺度和生活气息就串起来了。接下来可以按体力选择东西六宫或角楼方向继续慢慢看。",
    stops: [
      {
        order: 1,
        title: "午门前广场",
        tag: "总览",
        duration: "建议停留 3 分钟",
        action: "先站在午门外侧开阔处，抬头看城台和五凤楼，再确认中轴线往北的方向。",
        image: { kind: "entrance", caption: "示意参考图，非现场照片：午门外侧建立故宫第一眼的尺度感" },
        narration:
          "午门是故宫南侧最有仪式感的入口，红墙、城台和门洞一出来，气场直接拉满。这里先别急着冲进去，先看它的高度和对称感，你会发现故宫不是单栋建筑好看，而是一路用轴线和层层门院把气氛推上去。",
        lookFor: "午门城台、门洞、红墙尺度和人流进入方向",
        tip: "这里适合拍第一张到此一游照，但别站在主通道正中间太久。"
      },
      {
        order: 2,
        title: "太和殿丹陛",
        tag: "核心看点",
        duration: "建议停留 5 分钟",
        action: "进入太和门后先走到广场边缘，横向退几步看太和殿、台基和广场的整体比例。",
        image: { kind: "heritage", caption: "示意参考图，非现场照片：太和殿广场和高台基的核心视角" },
        narration:
          "太和殿是故宫外朝的视觉高潮，重点不是只看殿，而是看它怎么被大广场、高台基和层层栏杆托起来。你站远一点会更明显：建筑像被舞台灯打中，旁边一切都在帮它烘托气势。这个设计很会拿捏游客心理，属于古代空间导演。",
        lookFor: "太和殿屋顶、三层台基、丹陛石、广场留白和中轴线",
        tip: "人多时可以站到广场侧边看，视角更完整，也更容易拍出层次。"
      },
      {
        order: 3,
        title: "乾清宫前",
        tag: "历史转场",
        duration: "建议停留 4 分钟",
        action: "从外朝继续往北走，到乾清宫前放慢脚步，观察空间从宏大仪式转向内廷生活。",
        image: { kind: "heritage", caption: "示意参考图，非现场照片：乾清宫前的内廷转场视角" },
        narration:
          "走到乾清宫一带，故宫的感觉会从“上朝大片”慢慢切到“宫廷日常”。这里是内廷的重要区域，尺度比太和殿广场收住一些，人的想象也更容易进到真实生活里。别小看这种空间变化，它像电影换了场景，刚才是大场面，现在开始讲人物关系了。",
        lookFor: "乾清宫匾额、院落尺度、门殿关系和空间收束感",
        tip: "这一段适合边走边听，不用每个角度都停很久，感受气氛变化更重要。"
      },
      {
        order: 4,
        title: "御花园",
        tag: "细节观察",
        duration: "建议停留 4 分钟",
        action: "进入御花园后先别只找出口，绕到树石旁边看亭子、古树和假山的组合。",
        image: { kind: "detail", caption: "示意参考图，非现场照片：御花园亭台树石的细节视角" },
        narration:
          "御花园是故宫路线里很适合缓一口气的地方。前面一路红墙黄瓦、规矩很强，到这里突然多了树、石头、亭子和曲折小路，像严肃会议后终于到了茶歇区。这里的看点在细节：树影、石纹、亭子的比例，会让故宫不只是威严，也有生活感。",
        lookFor: "古树、假山、亭台、铺地纹理和树影变化",
        tip: "人多时别卡在窄路口拍照，往旁边挪一步通常会舒服很多。"
      },
      {
        order: 5,
        title: "神武门回望",
        tag: "拍照回望",
        duration: "建议停留 2 分钟",
        action: "接近神武门时回头看刚才走过的方向，把午门到内廷的路线在脑子里连成一条线。",
        image: { kind: "view", caption: "示意参考图，非现场照片：神武门附近回望故宫路线" },
        narration:
          "神武门是这条中轴游览的收尾点。走到这里再回头，你会发现故宫厉害的地方不是某一处单点，而是一路递进的秩序感。刚才那些门、殿、院子和花园，像一串连招，走完才知道它为什么能让人记这么久。",
        lookFor: "北侧出口方向、城门轮廓、回望路线和人流离场方向",
        tip: "离开前确认下一站方向，去景山看故宫全景会很顺路。"
      }
    ]
  },
  "西湖": {
    title: "西湖经典湖岸慢游路线",
    intro: "西湖不能用赶路的方式打开，咱们从断桥白堤慢慢走，像给眼睛泡一杯清茶，边走边看湖、桥、树和远山。",
    closing: "这一趟从桥、堤、湖面到远景收住，西湖的味道就出来了。后面可以按体力继续坐船、逛孤山，或者找个湖边位置发呆。",
    stops: [
      {
        order: 1,
        title: "断桥白堤入口",
        tag: "总览",
        duration: "建议停留 3 分钟",
        action: "先站在断桥附近看湖面和白堤方向，确认自己沿湖慢走，不要一上来就冲刺。",
        image: { kind: "entrance", caption: "示意参考图，非现场照片：断桥与白堤入口的湖岸视角" },
        narration:
          "断桥是西湖最容易被游客记住的开场，桥、湖面、树影和人流一下子把气氛铺开。这里适合先建立西湖的节奏：别追求每一步都有大景，西湖厉害在它很会留白，像一张会呼吸的明信片。",
        lookFor: "断桥轮廓、白堤方向、湖面开阔感和岸边树影",
        tip: "早晚光线更柔，人多时沿桥侧慢慢通过，别在桥面中间久停。"
      },
      {
        order: 2,
        title: "平湖秋月",
        tag: "核心看点",
        duration: "建议停留 4 分钟",
        action: "沿白堤往里走，到湖面更开阔的位置停下，看近处水面和远处山线。",
        image: { kind: "view", caption: "示意参考图，非现场照片：平湖秋月附近的湖面远景" },
        narration:
          "平湖秋月看的是一种安静的层次，近处是水，远处是山，中间还有岸线和树影过渡。它不是那种一眼把你震住的景，而是越看越舒服。你可以把手机放低一点，湖面会显得更宽，整个人也会跟着慢下来。",
        lookFor: "湖面倒影、远山线条、岸边树影和开阔水域",
        tip: "拍照时少用过度滤镜，西湖本身已经很会调色了。"
      },
      {
        order: 3,
        title: "苏堤春晓",
        tag: "步行动线",
        duration: "建议停留 4 分钟",
        action: "往苏堤方向移动时，留意堤、桥、柳树和湖面怎样一段一段展开。",
        image: { kind: "street", caption: "示意参考图，非现场照片：苏堤步道和湖岸树影视角" },
        narration:
          "苏堤的妙处在“走起来”。桥不是孤零零的桥，柳树也不是背景板，它们会随着脚步一段段变化。这里的游览方式很简单：慢点走，别把它当健步赛道。每过一小段回头看，湖面和堤岸的关系都会换一个表情。",
        lookFor: "堤岸曲线、桥洞、柳树、湖面分隔和回望视角",
        tip: "这段适合边听边走，累了就找湖边长椅停一下。"
      },
      {
        order: 4,
        title: "雷峰塔远眺",
        tag: "拍照回望",
        duration: "建议停留 3 分钟",
        action: "找一个能看到雷峰塔方向的开阔湖岸，先看塔和湖面的距离关系，再拍照。",
        image: { kind: "view", caption: "示意参考图，非现场照片：湖岸远眺雷峰塔方向" },
        narration:
          "雷峰塔适合远远地看，它和湖面、山色放在一起，才有西湖故事里的那种画面感。这里不要只把塔拉满屏，稍微留一点湖面和天空，照片会更有呼吸感。简单说，别把雷峰塔拍成证件照，它值得一个环境大片。",
        lookFor: "雷峰塔轮廓、湖面留白、远山背景和岸边前景",
        tip: "长焦能压缩远近关系，普通手机可以试试 2 倍焦段。"
      },
      {
        order: 5,
        title: "湖滨收尾",
        tag: "收尾",
        duration: "建议停留 2 分钟",
        action: "回到湖滨开阔处，找个不挡路的位置回看湖面，把刚才的桥、堤、塔串起来。",
        image: { kind: "view", caption: "示意参考图，非现场照片：湖滨开阔处的收尾视角" },
        narration:
          "最后在湖滨收个尾。西湖这一路不是靠一个点取胜，而是桥、堤、湖、山慢慢叠起来。走到这里你会发现，刚才那些看似轻轻淡淡的画面，其实已经在脑子里排成了一组很完整的江南镜头。",
        lookFor: "湖面开阔感、城市边界、远山和刚才经过的方向",
        tip: "离开前看好返程交通，湖边好看归好看，走反方向也是真的费腿。"
      }
    ]
  },
  "王府井步行街": {
    title: "王府井步行街城市烟火路线",
    intro: "王府井适合按街区节奏逛：先看大街格局，再看老字号和商业橱窗，最后收在教堂前，城市味儿一下就立住了。",
    closing: "这一圈逛完，王府井不只是购物街，而是一段北京商业记忆和游客烟火气的混合现场。接下来可以继续找老字号，或者往东单、故宫方向延伸。",
    stops: [
      {
        order: 1,
        title: "南口步行街入口",
        tag: "总览",
        duration: "建议停留 2 分钟",
        action: "先站在步行街入口侧边，看道路宽度、人流方向和两侧店铺招牌。",
        image: { kind: "entrance", caption: "示意参考图，非现场照片：王府井步行街入口和人流视角" },
        narration:
          "王府井的第一眼看的是城市商业的开场：路面开阔、招牌密集、人流一直往里推。这里不是安静型景点，它的看点就是热闹本身。先别急着进店，站在入口看一下街区气势，像打开北京商业频道的片头。",
        lookFor: "步行街入口、道路尺度、招牌密度和人流方向",
        tip: "入口处人流大，拍照时靠边站，别把自己变成交通小障碍。"
      },
      {
        order: 2,
        title: "北京市百货大楼前",
        tag: "核心看点",
        duration: "建议停留 3 分钟",
        action: "沿街慢慢走到百货大楼一带，抬头看建筑立面和老商业街的尺度。",
        image: { kind: "heritage", caption: "示意参考图，非现场照片：百货大楼一带的商业街视角" },
        narration:
          "百货大楼一带是王府井商业记忆很集中的地方。它不像新商场那样只靠闪亮屏幕吸引人，而是带着老北京商业街的时间感。看立面、看橱窗、看人群，你会发现这里的热闹不是突然冒出来的，是很多代人逛街经验叠出来的。",
        lookFor: "百货建筑立面、橱窗、老字号标识和街道尺度",
        tip: "这里适合横向看街景，不要只盯着单个店门。"
      },
      {
        order: 3,
        title: "王府井小吃街口",
        tag: "烟火气",
        duration: "建议停留 3 分钟",
        action: "到小吃街入口附近先看摊位、人流和气味来源，再决定要不要进去细逛。",
        image: { kind: "street", caption: "示意参考图，非现场照片：小吃街入口的烟火气视角" },
        narration:
          "小吃街口是王府井的烟火气按钮，一靠近就能感觉到游客雷达开始疯狂转动。这里适合观察北京旅游街区的另一面：招牌、队伍、香味和选择困难症同时出现。建议先看一圈再下手，别被第一口香味直接拿下钱包。",
        lookFor: "摊位招牌、排队位置、气味来源和人群停留点",
        tip: "先看明码标价和卫生情况，想尝鲜可以少量购买，给后面留点肚子。"
      },
      {
        order: 4,
        title: "王府井天主堂前",
        tag: "拍照回望",
        duration: "建议停留 3 分钟",
        action: "走到教堂前广场，转身对比教堂立面和商业街氛围，再找侧前方拍照。",
        image: { kind: "view", caption: "示意参考图，非现场照片：王府井天主堂前广场收尾视角" },
        narration:
          "王府井天主堂前是很适合收尾的地方，因为它把商业街的热闹突然切成一个更安静的画面。教堂立面、广场和周围店铺放在一起，有一种城市混搭感。前一秒你还在被小吃香味追着跑，后一秒就进入建筑大片，王府井这反差挺会整活。",
        lookFor: "教堂立面、广场空间、商业街背景和拍照人群",
        tip: "拍教堂时稍微侧一点，能避开正面人群，也更有建筑层次。"
      }
    ]
  },
  "景山公园": {
    title: "景山公园登高看城路线",
    intro: "景山适合先看山脚，再登高看中轴线。别一上来就猛爬，咱们按节奏走，最后把故宫和北京城一起收进眼睛里。",
    closing: "登到高处再看北京中轴线，景山的价值就很直观了。下山时可以选择往故宫神武门或北海方向继续逛。",
    stops: [
      {
        order: 1,
        title: "南门山脚",
        tag: "总览",
        duration: "建议停留 2 分钟",
        action: "从南门进入后先在山脚停一下，看道路分叉和上山方向。",
        image: { kind: "entrance", caption: "示意参考图，非现场照片：景山南门山脚入口视角" },
        narration:
          "景山的开场很直接：一座不算特别高、但位置特别聪明的山。它在故宫北侧，登上去以后视野会突然打开。山脚先看清路线，别急着爬，毕竟腿是自己的，风景又不会跑。",
        lookFor: "南门方向、上山步道、树荫和人流分叉",
        tip: "上山前可以先确认鞋子和水，台阶不长，但也别太潇洒。"
      },
      {
        order: 2,
        title: "万春亭登高点",
        tag: "核心看点",
        duration: "建议停留 5 分钟",
        action: "登到万春亭附近后先稳住呼吸，再面向南侧看故宫屋顶和城市轴线。",
        image: { kind: "view", caption: "示意参考图，非现场照片：万春亭俯瞰故宫方向" },
        narration:
          "万春亭是景山最关键的视角，站在这里往南看，故宫的屋顶、院落和中轴线会一下铺开。这个角度特别适合理解北京城的秩序感：下面不是一堆房子随便摆，是一整套空间逻辑在排队营业。",
        lookFor: "故宫屋顶群、中轴线、远近层次和南侧视野",
        tip: "拍全景时先擦镜头，手机举稳一点，别让好风景输给手抖。"
      },
      {
        order: 3,
        title: "寿皇殿方向",
        tag: "细节观察",
        duration: "建议停留 3 分钟",
        action: "从高点下来后往寿皇殿方向看，观察红墙、院落和园林空间的变化。",
        image: { kind: "heritage", caption: "示意参考图，非现场照片：寿皇殿方向的红墙院落视角" },
        narration:
          "景山不只是一个观景台，园内还有红墙、院落和树木组成的空间层次。往寿皇殿方向看，氛围会从登高开阔切回到规整安静。这里适合把脚步放慢，看看园林怎么用墙、门和树影组织视线。",
        lookFor: "红墙、院门、树影、院落尺度和安静空间",
        tip: "下山时别边看手机边走台阶，风景可以回放，脚踝不太行。"
      },
      {
        order: 4,
        title: "西侧回望点",
        tag: "拍照回望",
        duration: "建议停留 2 分钟",
        action: "走到西侧较开阔的位置，回头看山体、亭子和刚才登高的路线。",
        image: { kind: "view", caption: "示意参考图，非现场照片：景山西侧回望山体和亭子" },
        narration:
          "最后在西侧找个位置回望景山，你会发现它的妙处是高度刚刚好，不累到怀疑人生，又足够把北京城的层次看清。这个收尾点适合补一张路线回忆照，告诉自己：刚才那几级台阶，值了。",
        lookFor: "山体轮廓、亭子位置、树冠层次和下山方向",
        tip: "如果时间充足，可以从这里规划去北海或故宫周边继续逛。"
      }
    ]
  }
};

app.use(express.json({ limit: "1mb" }));

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, service: "local-guide-mvp" });
});

app.post("/api/location/nearby", async (req, res) => {
  const latitude = Number(req.body?.latitude);
  const longitude = Number(req.body?.longitude);

  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return res.status(400).json({ error: "请提供有效的经纬度。" });
  }

  try {
    if (!amapKey) {
      return res.json(createDemoLocation(latitude, longitude));
    }

    const location = `${longitude},${latitude}`;
    const [regeo, pois] = await Promise.all([
      fetchAmap("/v3/geocode/regeo", {
        location,
        extensions: "all",
        radius: "1000",
        roadlevel: "0"
      }),
      fetchAmap("/v5/place/around", {
        location,
        radius: "3000",
        sortrule: "distance",
        types: "110000|100000|140000|080000",
        page_size: "10"
      })
    ]);

    const address = regeo?.regeocode?.formatted_address || "当前位置";
    const component = regeo?.regeocode?.addressComponent || {};
    const regeoPois = Array.isArray(regeo?.regeocode?.pois) ? regeo.regeocode.pois : [];
    const aroundPois = Array.isArray(pois?.pois) ? pois.pois : [];
    const candidates = [...aroundPois, ...regeoPois].map(normalizePoi).filter(Boolean);
    const uniqueCandidates = dedupePlaces(candidates);
    const current = uniqueCandidates[0] || {
      id: `current-${latitude.toFixed(5)}-${longitude.toFixed(5)}`,
      name: address,
      type: "当前位置",
      address,
      distance: 0,
      latitude,
      longitude
    };

    return res.json({
      source: "amap",
      current,
      city: normalizeCity(component.city || component.province || ""),
      district: component.district || "",
      address,
      places: uniqueCandidates.slice(0, 8)
    });
  } catch (error) {
    console.error(error);
    return res.status(502).json({
      error: "地点识别暂时不可用，已切换为演示数据。",
      ...createDemoLocation(latitude, longitude)
    });
  }
});

app.post("/api/guide/generate", async (req, res) => {
  const place = req.body?.place;
  const city = String(req.body?.city || "");
  const district = String(req.body?.district || "");
  const voicePack = String(req.body?.voicePack || "xiaotuantu_funny_scenic");

  if (!place?.name) {
    return res.status(400).json({ error: "请选择一个地点。" });
  }

  const cacheKey = `${voicePack}:${city}:${district}:${place.name}:${place.type || ""}`;
  const cached = guideCache.get(cacheKey);
  if (cached && Date.now() - cached.createdAt < CACHE_TTL_MS) {
    return res.json({ source: cached.source, cached: true, guide: cached.guide, tour: cached.tour });
  }

  try {
    const provider = getGuideProvider();
    const baseTour =
      provider === "deepseek"
        ? await generateGuideWithDeepSeek({ place, city, district, voicePack })
        : provider === "openai"
          ? await generateGuideWithOpenAI({ place, city, district, voicePack })
          : createTemplateGuide({ place, city, district, voicePack });
    const tour = await augmentTourImages(baseTour, { place, city });
    const guide = tourToGuide(tour);

    guideCache.set(cacheKey, {
      createdAt: Date.now(),
      source: provider,
      guide,
      tour
    });

    return res.json({ source: provider, cached: false, guide, tour });
  } catch (error) {
    console.error(error);
    const tour = await augmentTourImages(createTemplateGuide({ place, city, district, voicePack }), { place, city });
    const guide = tourToGuide(tour);
    return res.json({ source: "template", cached: false, guide, tour });
  }
});

if (existsSync(indexHtmlPath)) {
  app.use(express.static(distDir));
  app.get(/^\/(?!api(?:\/|$)).*/, (_req, res) => {
    res.sendFile(indexHtmlPath);
  });
}

const isDirectRun = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectRun) {
  app.listen(port, () => {
    console.log(`Guide API listening on http://localhost:${port}`);
  });
}

function getGuideProvider() {
  if (deepSeekKey) return "deepseek";
  if (openAiKey) return "openai";
  return "template";
}

async function fetchAmap(path, params) {
  const url = new URL(`https://restapi.amap.com${path}`);
  url.searchParams.set("key", amapKey);
  Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, value));

  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`AMap request failed: ${response.status}`);
  }

  const data = await response.json();
  if (data.status && data.status !== "1") {
    throw new Error(data.info || "AMap returned an error");
  }
  return data;
}

async function generateGuideWithOpenAI({ place, city, district, voicePack }) {
  const prompt = createGuidePrompt({ place, city, district, voicePack });

  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${openAiKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model: openAiModel,
      input: prompt,
      temperature: 0.45,
      max_output_tokens: 2000
    })
  });

  if (!response.ok) {
    throw new Error(`OpenAI request failed: ${response.status}`);
  }

  const data = await response.json();
  const text = data.output_text || extractResponseText(data);
  if (!text?.trim()) {
    throw new Error("OpenAI returned empty guide text");
  }

  return parseAndNormalizeProviderTour(text, { place, city, district });
}

async function generateGuideWithDeepSeek({ place, city, district, voicePack }) {
  const prompt = createGuidePrompt({ place, city, district, voicePack });
  const text = await requestDeepSeekGuide([
    {
      role: "system",
      content:
        "你是一个可靠、中文表达自然的景点讲解生成器。必须输出合法 JSON 对象，不要 Markdown，不要解释。"
    },
    {
      role: "user",
      content: prompt
    }
  ]);

  try {
    return parseAndNormalizeProviderTour(text, { place, city, district });
  } catch (error) {
    console.warn(`[guide-fallback] ai_parse_failed: ${error.message}`);
    const repairText = await requestDeepSeekGuide([
      {
        role: "system",
        content:
          "你只负责把用户提供的内容修复为合法 JSON 对象。输出必须符合 tour 结构，不要 Markdown，不要解释。"
      },
      {
        role: "user",
        content: [
          "把下面内容修复为严格 JSON，字段必须包含 title、intro、stops、closing。",
          "stops 必须有 3 到 5 站，每站包含 order、title、tag、duration、action、image、narration、lookFor、tip。",
          "站点名必须是具体景点内部空间或看点，不要入口总览、核心看点、细节观察、收尾视角这类泛化词。",
          `地点：${place.name}`,
          `城市：${city || "未知"}`,
          "原始内容：",
          text
        ].join("\n")
      }
    ]);
    return parseAndNormalizeProviderTour(repairText, { place, city, district });
  }
}

async function requestDeepSeekGuide(messages) {
  const response = await fetch("https://api.deepseek.com/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${deepSeekKey}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model: deepSeekModel,
      messages,
      response_format: { type: "json_object" },
      stream: false,
      temperature: 0.45,
      max_tokens: 2000
    })
  });

  if (!response.ok) {
    throw new Error(`DeepSeek request failed: ${response.status}`);
  }

  const data = await response.json();
  const text = data?.choices?.[0]?.message?.content;
  if (!text?.trim()) {
    throw new Error("DeepSeek returned empty guide text");
  }

  return text;
}

function createGuidePrompt({ place, city, district, voicePack }) {
  const knownStops = getLandmarkGuide(place.name)?.stops?.map((stop) => stop.title).join("、");
  return [
    "你是一位中文景点搞笑导游，风格活泼、接地气、语速轻快，像一个懂历史、会接梗、但不油腻的朋友。",
    "请根据地点生成一段适合游客边走边听的讲解，采用“小团团风格模拟”：元气、俏皮、反应快、偶尔抖包袱，但不要模仿真人身份或声纹。",
    "要求：事实谨慎，不编造具体年代、人物或典故；笑点来自观察、比喻和游客体验，不冒犯地域、群体、宗教或历史苦难。",
    "语气：像景区门口拿着小喇叭但很有文化的导游，可以俏皮、轻松、带一点可爱吐槽，但不要低俗、不要尬笑、不要网络烂梗堆砌。",
    "请按游客正常游览顺序生成3到5站路线。必须根据这个景点的真实内部空间、标志建筑、街区节点或自然看点来写。",
    "禁止使用泛化站点名：入口总览、核心看点、细节观察、收尾视角、第一站、第二站。站点名必须像“午门前广场”“太和殿丹陛”“断桥白堤入口”这样具体。",
    "每站讲解必须包含游客现场能看见的细节，例如建筑、湖面、街道、匾额、树影、人流、轴线、远山或店铺招牌。",
    knownStops ? `如果地点匹配，可优先参考这些真实站点，但不要机械照抄：${knownStops}` : "",
    "只返回严格 json，不要Markdown，不要代码块。",
    "JSON结构：{\"title\":\"路线标题\",\"intro\":\"路线开场\",\"stops\":[{\"order\":1,\"title\":\"站点名\",\"tag\":\"总览|核心看点|细节观察|拍照回望\",\"duration\":\"建议停留 2 分钟\",\"action\":\"怎么走或怎么看的导游动作指令\",\"image\":{\"kind\":\"entrance|heritage|detail|view|street\",\"caption\":\"示意参考图说明\"},\"narration\":\"本站讲解\",\"lookFor\":\"观察重点\",\"tip\":\"游览提示\"}],\"closing\":\"收尾语\"}",
    "每站讲解要跟顺序有关，例如入口总览、核心看点、细节观察、最佳拍照或收尾点。每站必须包含action、duration、tag。image.caption必须标明“示意参考图，非现场照片”。",
    `语音包：${voicePack}`,
    `城市：${city || "未知"}`,
    `区域：${district || "未知"}`,
    `地点：${place.name}`,
    `类型：${place.type || "未知"}`,
    `地址：${place.address || "未知"}`
  ].filter(Boolean).join("\n");
}

function parseTourJson(text) {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1];
  const candidate = fenced || trimmed.match(/\{[\s\S]*\}/)?.[0] || trimmed;
  return JSON.parse(candidate);
}

function parseAndNormalizeProviderTour(text, context) {
  return normalizeTour(parseTourJson(text), context);
}

function normalizeTour(rawTour, { place, city, district }) {
  const fallback = createTemplateGuide({ place, city, district });
  const stops = Array.isArray(rawTour?.stops) ? rawTour.stops : [];
  const normalizedStops = stops
    .slice(0, 5)
    .map((stop, index) => normalizeStop(stop, index, place))
    .filter((stop) => stop.narration);

  if (normalizedStops.length < 3) {
    console.warn(`[guide-fallback] too_few_stops: ${place.name}`);
    return fallback;
  }

  if (isLowSpecificityRoute(normalizedStops, place)) {
    console.warn(`[guide-fallback] low_specificity: ${place.name}`);
    return fallback;
  }

  return {
    title: String(rawTour.title || `${place.name}顺序游览路线`).slice(0, 60),
    intro: String(rawTour.intro || `我们按正常游览顺序走进${place.name}。`).trim(),
    stops: normalizedStops.map((stop, index) => ({ ...stop, order: index + 1 })),
    closing: String(rawTour.closing || "这段路线到这里收束，接下来可以按自己的节奏继续逛。").trim()
  };
}

function normalizeStop(stop, index, place) {
  const meta = defaultStopMeta(index);
  const title = String(stop?.title || "").trim();
  const narration = String(stop?.narration || "").trim();
  const fallbackNoun = title && !isGenericStopTitle(title) ? title : `${place.name}第${index + 1}处看点`;

  return {
    order: Number(stop?.order) || index + 1,
    title: String(title || fallbackNoun).slice(0, 40),
    tag: String(stop?.tag || meta.tag).slice(0, 20),
    duration: String(stop?.duration || meta.duration).slice(0, 24),
    action: String(stop?.action || meta.action).trim(),
    image: normalizeTourImage(stop?.image, index),
    narration,
    lookFor: String(stop?.lookFor || `${fallbackNoun}的现场细节、空间关系和游客停留点`).trim(),
    tip: String(stop?.tip || "先看现场再拍照，避开主通道停留会更舒服。").trim()
  };
}

function isLowSpecificityRoute(stops, place) {
  const genericCount = stops.filter((stop) => isGenericStopTitle(stop.title)).length;
  if (genericCount >= 2) return true;

  const landmark = getLandmarkGuide(place.name);
  if (!landmark) return false;

  const specificKeywords = new Set(
    landmark.stops.flatMap((stop) =>
      stop.title
        .split(/[、，,。\s]/)
        .flatMap((part) => part.match(/[\u4e00-\u9fa5]{2,}/g) || [])
    )
  );
  const combined = stops.map((stop) => `${stop.title} ${stop.narration} ${stop.lookFor}`).join(" ");
  return ![...specificKeywords].some((keyword) => combined.includes(keyword));
}

function isGenericStopTitle(title) {
  const normalized = String(title || "").replace(/\s/g, "");
  return (
    genericStopTitles.has(normalized) ||
    /^第?[一二三四五六七八九\d]+站?$/.test(normalized) ||
    /^(入口|核心|细节|收尾|总览|主景|拍照点)$/.test(normalized)
  );
}

function normalizeTourImage(image, index) {
  const kinds = ["entrance", "heritage", "detail", "view", "street"];
  const kind = kinds.includes(image?.kind) ? image.kind : kinds[index % kinds.length];
  const caption = String(image?.caption || "示意参考图，非现场照片：用于辅助想象现场视角").slice(0, 80);
  return {
    kind,
    caption: caption.includes("非现场照片") ? caption : `示意参考图，非现场照片：${caption}`,
    source: "fallback",
    isRealPhoto: false
  };
}

async function augmentTourImages(tour, { place, city }) {
  if (!tour?.stops?.length) return tour;

  const stops = await Promise.all(
    tour.stops.map(async (stop, index) => ({
      ...stop,
      image: await resolveStopImage({ stop, index, place, city })
    }))
  );

  return { ...tour, stops };
}

async function resolveStopImage({ stop, index, place, city }) {
  const fallback = normalizeTourImage(stop.image, index);
  const localImage = getLocalImage(place.name, index);
  if (localImage) {
    return { ...fallback, ...localImage, source: "local", isRealPhoto: true };
  }

  if (!enableRealImages) return fallback;

  const cacheKey = `${place.name}:${stop.title}:${city}`;
  const cached = imageCache.get(cacheKey);
  if (cached && Date.now() - cached.createdAt < IMAGE_CACHE_TTL_MS) {
    return cached.image || fallback;
  }

  try {
    const image = await fetchWikimediaImage(`${place.name} ${stop.title}`) || await fetchWikimediaImage(`${place.name} ${city}`);
    const resolved = image ? { ...fallback, ...image, source: "wikimedia", isRealPhoto: true } : fallback;
    imageCache.set(cacheKey, { createdAt: Date.now(), image: resolved });
    return resolved;
  } catch (error) {
    console.error(error);
    imageCache.set(cacheKey, { createdAt: Date.now(), image: fallback });
    return fallback;
  }
}

function getLocalImage(placeName, index) {
  const key = Object.keys(localImageCatalog).find((name) => placeName.includes(name) || name.includes(placeName));
  const images = key ? localImageCatalog[key] : null;
  if (!images?.length) return null;
  return images[index % images.length];
}

async function fetchWikimediaImage(query) {
  const url = new URL("https://commons.wikimedia.org/w/api.php");
  url.searchParams.set("action", "query");
  url.searchParams.set("generator", "search");
  url.searchParams.set("gsrsearch", query);
  url.searchParams.set("gsrnamespace", "6");
  url.searchParams.set("gsrlimit", "6");
  url.searchParams.set("prop", "imageinfo");
  url.searchParams.set("iiprop", "url|extmetadata|mime");
  url.searchParams.set("iiurlwidth", "960");
  url.searchParams.set("format", "json");
  url.searchParams.set("origin", "*");

  const response = await fetch(url, {
    headers: {
      "User-Agent": "LocalGuideMVP/0.1 (https://localhost)"
    }
  });

  if (!response.ok) return null;

  const data = await response.json();
  const pages = Object.values(data?.query?.pages || {});
  const imagePage = pages.find((page) => {
    const info = page?.imageinfo?.[0];
    return info?.thumburl && info?.mime?.startsWith("image/") && !/\.pdf$/i.test(info.url || "");
  });

  if (!imagePage) return null;

  const info = imagePage.imageinfo[0];
  const meta = info.extmetadata || {};
  const credit = cleanWikimediaText(meta.Artist?.value || meta.Credit?.value || "Wikimedia Commons");
  const license = cleanWikimediaText(meta.LicenseShortName?.value || meta.UsageTerms?.value || "Wikimedia Commons");

  return {
    url: info.thumburl || info.url,
    caption: `实景参考图：${cleanFileTitle(imagePage.title)}`,
    credit,
    license,
    pageUrl: info.descriptionurl
  };
}

function cleanWikimediaText(value) {
  return String(value || "")
    .replace(/<[^>]*>/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
}

function cleanFileTitle(title) {
  return String(title || "")
    .replace(/^File:/, "")
    .replace(/\.[a-z0-9]+$/i, "")
    .replace(/_/g, " ")
    .slice(0, 80);
}

function getLandmarkGuide(placeName) {
  const normalizedPlace = normalizeNameForMatch(placeName);
  const key = Object.keys(landmarkGuideCatalog).find((name) => {
    const normalizedName = normalizeNameForMatch(name);
    return normalizedPlace.includes(normalizedName) || normalizedName.includes(normalizedPlace);
  });
  return key ? landmarkGuideCatalog[key] : null;
}

function cloneGuide(guide) {
  return {
    title: guide.title,
    intro: guide.intro,
    stops: guide.stops.map((stop) => ({
      ...stop,
      image: { ...stop.image }
    })),
    closing: guide.closing
  };
}

function normalizeNameForMatch(value) {
  return String(value || "").replace(/\s|景区|风景名胜区|旅游区/g, "");
}

function defaultStopMeta(index) {
  const defaults = [
    { tag: "总览", duration: "建议停留 2 分钟", action: "先站在入口外侧，观察整体人流和主要方向。" },
    { tag: "核心看点", duration: "建议停留 4 分钟", action: "往主景方向慢慢移动，先看整体，再看两侧细节。" },
    { tag: "细节观察", duration: "建议停留 3 分钟", action: "靠近说明牌或建筑边缘，把视线放低一点、放近一点。" },
    { tag: "拍照回望", duration: "建议停留 2 分钟", action: "找一个开阔位置回头看，把刚走过的路线串起来。" },
    { tag: "收尾", duration: "建议停留 2 分钟", action: "放慢脚步，确认出口方向，再补一个自己喜欢的视角。" }
  ];
  return defaults[index] || defaults[defaults.length - 1];
}

function tourToGuide(tour) {
  if (!tour?.stops?.length) return "";
  return [
    tour.intro,
    ...tour.stops.map(
      (stop) =>
        `第${stop.order}站：${stop.title}。${stop.action} ${stop.narration} 观察重点：${stop.lookFor} 建议时间：${stop.duration} 游览提示：${stop.tip}`
    ),
    tour.closing
  ]
    .filter(Boolean)
    .join("\n\n");
}

function extractResponseText(data) {
  return data?.output
    ?.flatMap((item) => item.content || [])
    ?.filter((content) => content.type === "output_text" || content.text)
    ?.map((content) => content.text)
    ?.join("\n");
}

function normalizePoi(poi) {
  const location = typeof poi.location === "string" ? poi.location.split(",") : [];
  const longitude = Number(location[0]);
  const latitude = Number(location[1]);

  if (!poi.name) return null;

  return {
    id: String(poi.id || `${poi.name}-${poi.location || ""}`),
    name: poi.name,
    type: poi.type || poi.typecode || "地点",
    address: Array.isArray(poi.address) ? poi.address.join("") : poi.address || "",
    distance: Number(poi.distance || 0),
    latitude: Number.isFinite(latitude) ? latitude : undefined,
    longitude: Number.isFinite(longitude) ? longitude : undefined
  };
}

function dedupePlaces(places) {
  const seen = new Set();
  return places.filter((place) => {
    const key = place.name.replace(/\s/g, "");
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function normalizeCity(city) {
  return Array.isArray(city) ? city[0] || "" : city;
}

function createDemoLocation(latitude, longitude) {
  const places = [
    {
      id: "demo-palace",
      name: "故宫博物院",
      type: "风景名胜;文化古迹",
      address: "北京市东城区景山前街4号",
      distance: 120,
      latitude: 39.916345,
      longitude: 116.397155
    },
    {
      id: "demo-jingshan",
      name: "景山公园",
      type: "风景名胜;公园广场",
      address: "北京市西城区景山西街44号",
      distance: 780,
      latitude: 39.925105,
      longitude: 116.396516
    },
    {
      id: "demo-wangfujing",
      name: "王府井步行街",
      type: "购物服务;特色街区",
      address: "北京市东城区王府井大街",
      distance: 1450,
      latitude: 39.913598,
      longitude: 116.411667
    }
  ];

  return {
    source: "demo",
    current: {
      ...places[0],
      latitude,
      longitude
    },
    city: "北京市",
    district: "东城区",
    address: "演示模式：配置 AMAP_WEB_SERVICE_KEY 后会识别真实位置",
    places
  };
}

function createTemplateGuide({ place, city, district }) {
  const landmarkGuide = getLandmarkGuide(place.name);
  if (landmarkGuide) {
    return cloneGuide(landmarkGuide);
  }

  const where = [city, district].filter(Boolean).join("") || "这座城市";
  const placeType = place.type ? place.type.split(";")[0] : "当地特色地点";
  const placeName = place.name;
  return {
    title: `${placeName}现场观察路线`,
    intro: `来啦，我们用一条轻量路线打开${placeName}。它位于${where}，属于${placeType}，先把方向、人流和主景关系看明白，再慢慢进入细节。`,
    stops: [
      {
        order: 1,
        title: `${placeName}到达点`,
        tag: "总览",
        duration: "建议停留 2 分钟",
        action: `先站在${placeName}入口或到达点侧边，别挡主通道，观察人流从哪里进、往哪里走。`,
        image: { kind: "entrance", caption: `示意参考图，非现场照片：${placeName}到达点的第一眼方向感` },
        narration: `第一站先在${placeName}到达点站稳。这里位于${where}，先看入口、标识和整体空间，给大脑装一个小地图。别小看这个动作，路线感一有，后面就不会像开盲盒一样乱转。`,
        lookFor: `${placeName}标识、入口公告、人流方向和主要空间轮廓`,
        tip: "先确认出口、卫生间和集合点，后面逛起来更从容。"
      },
      {
        order: 2,
        title: `${placeName}主景位置`,
        tag: "核心看点",
        duration: "建议停留 4 分钟",
        action: `往${placeName}游客停留最多的主景方向慢慢走，先看整体轮廓，再退到侧边回望。`,
        image: { kind: "heritage", caption: `示意参考图，非现场照片：${placeName}主景位置的沉浸视角` },
        narration: `第二站看${placeName}最有代表性的主体。它的看点不只是“这里有个景”，而是主景、人流、空间尺度怎么配合，让大家愿意停下来。你先看整体，再看两侧细节，现场会比只刷照片更有层次。`,
        lookFor: `${placeName}主建筑或主景观、空间轴线、尺度变化和游客停留点`,
        tip: "拍照时避开主通道，不然照片里容易收获很多陌生人的后脑勺。"
      },
      {
        order: 3,
        title: `${placeName}细节观察点`,
        tag: "细节观察",
        duration: "建议停留 3 分钟",
        action: `靠近${placeName}的说明牌、边角或安静位置，把手机先放下十秒，看材质、文字和转角。`,
        image: { kind: "detail", caption: `示意参考图，非现场照片：${placeName}适合近距离观察的现场细节` },
        narration: `第三站把视线放低一点、放近一点。${placeName}真正有意思的内容，常常藏在说明牌、铺地、墙面、树影、招牌或转角里。别只让相机工作，眼睛也要上班，不然它会觉得自己只是手机支架。`,
        lookFor: `${placeName}现场说明牌、材质纹理、题字招牌、转角空间和光影变化`,
        tip: "看到说明牌可以停十秒，读完再看现场，会突然多懂一点。"
      },
      {
        order: 4,
        title: `${placeName}回望点`,
        tag: "拍照回望",
        duration: "建议停留 2 分钟",
        action: `走到${placeName}视野更开阔的位置，回头看刚才经过的方向，把路线在脑子里连成线。`,
        image: { kind: "view", caption: `示意参考图，非现场照片：${placeName}适合回望和拍照的收尾视角` },
        narration: `最后一站找一个能回望${placeName}整体关系的位置。逛景点就像看电影，结尾镜头要稳，才有“我真的来过”的感觉。到这里再回看，你会发现刚才的入口、主景和细节已经不是散点，而是一段完整体验。`,
        lookFor: `${placeName}开阔视角、光线方向、可回望的建筑、湖岸或街区关系`,
        tip: "离开前再看一眼路线，你会发现刚才的碎片已经串成一段完整体验。"
      }
    ],
    closing: `${placeName}这条顺序路线到这里收束。接下来可以按自己的节奏慢慢逛，别赶，好的地方值得多看两眼。`
  };
}

export { app, createTemplateGuide, normalizeTour };
