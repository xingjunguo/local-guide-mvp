import React from "react";
import { createRoot } from "react-dom/client";
import {
  Compass,
  Loader2,
  LocateFixed,
  MapPin,
  Pause,
  Play,
  RefreshCcw,
  RotateCcw,
  Search,
  Volume2,
  VolumeX
} from "lucide-react";
import "./styles.css";

type Place = {
  id: string;
  name: string;
  type?: string;
  address?: string;
  distance?: number;
  latitude?: number;
  longitude?: number;
};

type NearbyResponse = {
  source: "amap" | "demo";
  current: Place;
  city: string;
  district: string;
  address: string;
  places: Place[];
};

type TourImage = {
  kind: "entrance" | "heritage" | "detail" | "view" | "street";
  caption: string;
  url?: string;
  source?: "local" | "wikimedia" | "fallback";
  credit?: string;
  license?: string;
  pageUrl?: string;
  isRealPhoto?: boolean;
};

type TourStop = {
  order: number;
  title: string;
  tag: string;
  duration: string;
  action: string;
  image: TourImage;
  narration: string;
  lookFor: string;
  tip: string;
};

type Tour = {
  title: string;
  intro: string;
  stops: TourStop[];
  closing: string;
};

type LocateState = "idle" | "locating" | "ready" | "error";
type GuideState = "idle" | "loading" | "ready" | "error";
type PlaybackState = "idle" | "playing" | "paused" | "ended";
type PlaybackTarget = { type: "all"; label: string } | { type: "stop"; order: number; label: string };

const demoCoordinates = {
  latitude: 39.916345,
  longitude: 116.397155
};

function App() {
  const [locateState, setLocateState] = React.useState<LocateState>("idle");
  const [guideState, setGuideState] = React.useState<GuideState>("idle");
  const [location, setLocation] = React.useState<NearbyResponse | null>(null);
  const [selectedPlace, setSelectedPlace] = React.useState<Place | null>(null);
  const [guide, setGuide] = React.useState("");
  const [tour, setTour] = React.useState<Tour | null>(null);
  const [error, setError] = React.useState("");
  const [manualPlace, setManualPlace] = React.useState("");
  const [playbackState, setPlaybackState] = React.useState<PlaybackState>("idle");
  const [playbackTarget, setPlaybackTarget] = React.useState<PlaybackTarget>({ type: "all", label: "全程讲解" });
  const [failedImages, setFailedImages] = React.useState<Set<string>>(new Set());
  const [voices, setVoices] = React.useState<SpeechSynthesisVoice[]>([]);
  const [speechAvailable, setSpeechAvailable] = React.useState(false);
  const utteranceRef = React.useRef<SpeechSynthesisUtterance | null>(null);
  const speechSupported = speechAvailable;

  React.useEffect(() => {
    locateUser();
    return () => window.speechSynthesis?.cancel();
  }, []);

  React.useEffect(() => {
    if (selectedPlace && location) {
      void generateGuide(selectedPlace, location);
    }
  }, [selectedPlace?.id]);

  React.useEffect(() => {
    setSpeechAvailable(canUseSpeech());
  }, []);

  React.useEffect(() => {
    if (!speechSupported) return;

    const refreshVoices = () => setVoices(window.speechSynthesis.getVoices());
    refreshVoices();
    window.speechSynthesis.addEventListener("voiceschanged", refreshVoices);
    return () => window.speechSynthesis.removeEventListener("voiceschanged", refreshVoices);
  }, [speechSupported]);

  async function locateUser() {
    setLocateState("locating");
    setError("");
    stopSpeech();

    if (!navigator.geolocation) {
      setLocateState("error");
      setError("可以手动输入景点名，或先体验示例路线。");
      return;
    }

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        await fetchNearby(position.coords.latitude, position.coords.longitude);
      },
      () => {
        setLocateState("error");
        setError("可以手动输入景点名，或先体验示例路线。");
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  }

  async function fetchNearby(latitude: number, longitude: number) {
    try {
      setLocateState("locating");
      const response = await fetch("/api/location/nearby", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ latitude, longitude })
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "地点识别失败。");
      }

      setLocation(data);
      setSelectedPlace(data.current);
      setLocateState("ready");
      setError("");
    } catch (caught) {
      setLocateState("error");
      setError(caught instanceof Error ? caught.message : "地点识别失败。");
    }
  }

  async function generateGuide(place: Place, nearby: NearbyResponse) {
    try {
      setGuideState("loading");
      setGuide("");
      setTour(null);
      setFailedImages(new Set());
      stopSpeech();
      setPlaybackTarget({ type: "all", label: "全程讲解" });

      const response = await fetch("/api/guide/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          place,
          city: nearby.city,
          district: nearby.district,
          voicePack: "xiaotuantu_funny_scenic"
        })
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "讲解生成失败。");
      }

      setGuide(data.guide);
      setTour(isValidTour(data.tour) ? data.tour : null);
      setGuideState("ready");
    } catch (caught) {
      setGuideState("error");
      setError(caught instanceof Error ? caught.message : "讲解生成失败。");
    }
  }

  function submitManualPlace(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = manualPlace.trim();
    if (!name) return;

    const manualLocation: NearbyResponse = {
      source: "demo",
      current: {
        id: `manual-${name}`,
        name,
        type: "手动输入地点",
        address: "由用户手动输入"
      },
      city: "",
      district: "",
      address: "手动输入模式",
      places: []
    };

    setLocation(manualLocation);
    setSelectedPlace(manualLocation.current);
    setLocateState("ready");
    setError("");
  }

  function handlePrimaryPlayback() {
    if (!speechSupported || !currentSpeechText) return;

    if (playbackState === "playing") {
      window.speechSynthesis.pause();
      setPlaybackState("paused");
      return;
    }

    if (playbackState === "paused") {
      window.speechSynthesis.resume();
      setPlaybackState("playing");
      return;
    }

    startSpeech(currentSpeechText, playbackTarget);
  }

  function startSpeech(text: string, target: PlaybackTarget) {
    if (!speechSupported || !text) return;

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "zh-CN";
    utterance.voice = pickXiaotuantuVoice(voices);
    utterance.rate = 1.16;
    utterance.pitch = 1.28;
    utterance.onend = () => {
      utteranceRef.current = null;
      setPlaybackState("ended");
    };
    utterance.onerror = () => {
      utteranceRef.current = null;
      setPlaybackState("idle");
    };
    utteranceRef.current = utterance;
    window.speechSynthesis.speak(utterance);
    setPlaybackTarget(target);
    setPlaybackState("playing");
  }

  function replaySpeech() {
    if (!speechSupported || !currentSpeechText) return;
    startSpeech(currentSpeechText, playbackTarget);
  }

  function playStop(stop: TourStop) {
    const target = { type: "stop" as const, order: stop.order, label: `第${stop.order}站` };
    startSpeech(stopToSpeechText(stop), target);
  }

  function stopSpeech() {
    window.speechSynthesis?.cancel();
    utteranceRef.current = null;
    setPlaybackState("idle");
  }

  const statusText =
    locateState === "locating"
      ? "正在识别你附近的地点"
      : locateState === "ready"
        ? location?.source === "demo"
          ? "示例路线已载入"
          : "已识别当前位置"
        : locateState === "error"
          ? "需要一个地点来开始"
          : "准备定位";

  const allSpeechText = tour ? tourToSpeechText(tour) : guide;
  const currentSpeechText =
    playbackTarget.type === "stop" && tour
      ? stopToSpeechText(tour.stops.find((stop) => stop.order === playbackTarget.order) || tour.stops[0])
      : allSpeechText;
  const hasGuideContent = Boolean(tour || guide);
  const showFloatingPlayback = Boolean(speechSupported && hasGuideContent && guideState === "ready");

  return (
    <main className={showFloatingPlayback ? "app-shell has-floating-playback" : "app-shell"}>
      <section className="top-panel" aria-labelledby="place-title">
        <div className="brand-row">
          <div className="brand-mark" aria-hidden="true">
            <Compass size={22} />
          </div>
          <div>
            <p className="eyebrow">在地讲解</p>
            <h1 id="place-title">{selectedPlace?.name || "打开定位，听见此刻所在的地方"}</h1>
          </div>
        </div>

        <div className="status-strip">
          <MapPin size={18} aria-hidden="true" />
          <span>{statusText}</span>
        </div>

        {selectedPlace ? (
          <div className="place-meta">
            <span>{location?.city || "未知城市"}</span>
            <span>{location?.district || "当前位置"}</span>
            {selectedPlace.distance ? <span>{formatDistance(selectedPlace.distance)}</span> : null}
          </div>
        ) : null}

        {selectedPlace?.address ? <p className="address">{selectedPlace.address}</p> : null}

        <div className="action-row">
          <button className="primary-button" type="button" onClick={locateUser} disabled={locateState === "locating"}>
            {locateState === "locating" ? <Loader2 className="spin" size={18} /> : <LocateFixed size={18} />}
            <span>{locateState === "locating" ? "定位中" : "重新定位"}</span>
          </button>
          <button className="ghost-button" type="button" onClick={() => fetchNearby(demoCoordinates.latitude, demoCoordinates.longitude)}>
            <RefreshCcw size={18} />
            <span>体验示例路线</span>
          </button>
        </div>
      </section>

      <form className="manual-form" onSubmit={submitManualPlace}>
        <label htmlFor="manual-place">手动输入地点</label>
        <div className="input-row">
          <input
            id="manual-place"
            value={manualPlace}
            onChange={(event) => setManualPlace(event.target.value)}
            placeholder="例如：西湖、外滩、宽窄巷子"
          />
          <button type="submit" aria-label="生成手动地点讲解">
            <Search size={18} />
          </button>
        </div>
      </form>

      {error ? <p className={locateState === "error" && !selectedPlace ? "info-text" : "error-text"}>{error}</p> : null}

      <section className="guide-panel" aria-live="polite">
        <div className="guide-header">
          <div>
            <p className="eyebrow">中文讲解</p>
            <h2>{guideState === "loading" ? "正在整理路线" : "按顺序沉浸游览"}</h2>
            <span className="voice-badge">小团团风格语音包</span>
          </div>
          {hasGuideContent ? (
            <div className="playback-shell">
              <span className="playback-mode">当前：{playbackTarget.label}</span>
              <div className="playback-controls" aria-label="语音播放控制">
                <button
                  className="playback-button primary"
                  type="button"
                  onClick={handlePrimaryPlayback}
                  disabled={!speechSupported || !currentSpeechText || guideState !== "ready"}
                  aria-label={getPrimaryPlaybackLabel(playbackState, speechSupported)}
                  title={speechSupported ? getPrimaryPlaybackLabel(playbackState, speechSupported) : "当前浏览器不支持语音朗读"}
                >
                  {getPrimaryPlaybackIcon(playbackState, speechSupported)}
                  <span>{getPrimaryPlaybackLabel(playbackState, speechSupported)}</span>
                </button>
                <button
                  className="playback-button secondary"
                  type="button"
                  onClick={replaySpeech}
                  disabled={!speechSupported || !currentSpeechText || guideState !== "ready"}
                  aria-label="重播朗读"
                  title={speechSupported ? "重播朗读" : "当前浏览器不支持语音朗读"}
                >
                  <RotateCcw size={18} />
                  <span>重播</span>
                </button>
              </div>
            </div>
          ) : null}
        </div>

        {guideState === "loading" ? (
          <div className="route-loading" aria-label="路线生成中">
            <p className="route-kicker">先为你排好游览顺序</p>
            <ol>
              <li>识别入口视角</li>
              <li>安排核心看点</li>
              <li>准备实景参考图</li>
            </ol>
            <div className="skeleton-stack">
              <span />
              <span />
              <span />
              <span />
            </div>
          </div>
        ) : tour ? (
          <article className="tour-route">
            <header className="tour-intro">
              <p className="route-kicker">推荐游览顺序</p>
              <h3>{tour.title}</h3>
              <p>{tour.intro}</p>
            </header>
            <div className="tour-stop-list">
              {tour.stops.map((stop) => (
                <section className="tour-stop" key={`${stop.order}-${stop.title}`}>
                  <ReferenceImage
                    image={stop.image}
                    imageKey={`${selectedPlace?.id || selectedPlace?.name || "place"}-${stop.order}`}
                    failedImages={failedImages}
                    onImageError={(key) =>
                      setFailedImages((current) => {
                        const next = new Set(current);
                        next.add(key);
                        return next;
                      })
                    }
                  />
                  <div className="stop-body">
                    <div className="stop-heading">
                      <span>{stop.order}</span>
                      <div>
                        <h4>{stop.title}</h4>
                        <div className="stop-meta">
                          <small>{stop.tag}</small>
                          <small>{stop.duration}</small>
                        </div>
                      </div>
                    </div>
                    <div className="guide-action">
                      <strong>导游动作</strong>
                      <span>{stop.action}</span>
                    </div>
                    <p>{stop.narration}</p>
                    <div className="stop-note">
                      <strong>观察重点</strong>
                      <span>{stop.lookFor}</span>
                    </div>
                    <div className="stop-note">
                      <strong>游览提示</strong>
                      <span>{stop.tip}</span>
                    </div>
                    <button
                      className="listen-stop-button"
                      type="button"
                      onClick={() => playStop(stop)}
                      disabled={!speechSupported || guideState !== "ready"}
                    >
                      <Play size={17} />
                      <span>听这一站</span>
                    </button>
                  </div>
                </section>
              ))}
            </div>
            <p className="tour-closing">{tour.closing}</p>
          </article>
        ) : guide ? (
          <article className="guide-text">
            {guide.split("\n").map((paragraph) =>
              paragraph.trim() ? <p key={paragraph.slice(0, 32)}>{paragraph}</p> : null
            )}
          </article>
        ) : (
          <div className="empty-state">
            <Volume2 size={24} />
            <p>输入景点名，或点“体验示例路线”，我会像导游带队一样排好先看哪里、怎么走、停多久。</p>
          </div>
        )}
      </section>

      {tour ? <section className="nearby-panel" aria-labelledby="nearby-title">
        <div className="section-heading">
          <h2 id="nearby-title">逛完后看看附近</h2>
          <span>{location?.places?.length || 0} 个候选</span>
        </div>
        <div className="place-list">
          {(location?.places?.length ? location.places : selectedPlace ? [selectedPlace] : []).map((place) => (
            <button
              key={place.id}
              type="button"
              className={place.id === selectedPlace?.id ? "place-item active" : "place-item"}
              onClick={() => setSelectedPlace(place)}
            >
              <span className="place-name">{place.name}</span>
              <span className="place-detail">
                {place.type || "地点"}
                {place.distance ? ` · ${formatDistance(place.distance)}` : ""}
              </span>
            </button>
          ))}
        </div>
      </section> : null}

      {showFloatingPlayback ? (
        <aside className="floating-playback" aria-label="悬浮语音控制">
          <div className="floating-copy">
            <span>正在控制</span>
            <strong>{playbackTarget.label}</strong>
          </div>
          <div className="floating-actions">
            <button
              className="floating-main-button"
              type="button"
              onClick={handlePrimaryPlayback}
              aria-label={`悬浮${getPrimaryPlaybackLabel(playbackState, speechSupported)}`}
            >
              {getPrimaryPlaybackIcon(playbackState, speechSupported)}
              <span>{getPrimaryPlaybackLabel(playbackState, speechSupported)}</span>
            </button>
            <button className="floating-icon-button" type="button" onClick={replaySpeech} aria-label="悬浮重播">
              <RotateCcw size={18} />
            </button>
          </div>
        </aside>
      ) : null}
    </main>
  );
}

function formatDistance(distance: number) {
  return distance >= 1000 ? `${(distance / 1000).toFixed(1)} km` : `${Math.round(distance)} m`;
}

function canUseSpeech() {
  if (typeof window === "undefined") return false;
  return Boolean(
    "SpeechSynthesisUtterance" in window &&
      window.speechSynthesis &&
      typeof window.speechSynthesis.speak === "function" &&
      typeof window.speechSynthesis.pause === "function" &&
      typeof window.speechSynthesis.resume === "function" &&
      typeof window.speechSynthesis.cancel === "function"
  );
}

function ReferenceImage({
  image,
  imageKey,
  failedImages,
  onImageError
}: {
  image: TourImage;
  imageKey: string;
  failedImages: Set<string>;
  onImageError: (key: string) => void;
}) {
  const showRealImage = Boolean(image.url && image.isRealPhoto && !failedImages.has(imageKey));

  if (!showRealImage) {
    return (
      <div className={`reference-visual ${image.kind}`} role="img" aria-label={image.caption}>
        <span className="reference-label">示意参考图</span>
        <span className="reference-caption">{image.caption}</span>
      </div>
    );
  }

  return (
    <figure className="real-reference">
      <img src={image.url} alt={image.caption} loading="lazy" onError={() => onImageError(imageKey)} />
      <figcaption>
        <span className="reference-label">实景参考图</span>
        <span>{image.caption}</span>
        <small>
          {image.pageUrl ? (
            <a href={image.pageUrl} target="_blank" rel="noreferrer">
              {image.source === "wikimedia" ? "Wikimedia Commons" : "来源页"}
            </a>
          ) : (
            <span>{image.source === "local" ? "自建图源" : "图片来源"}</span>
          )}
          {image.credit ? <span> · {image.credit}</span> : null}
          {image.license ? <span> · {image.license}</span> : null}
        </small>
      </figcaption>
    </figure>
  );
}

function isValidTour(value: unknown): value is Tour {
  const tour = value as Tour;
  return Boolean(
    tour?.title &&
      tour?.intro &&
      Array.isArray(tour.stops) &&
      tour.stops.length >= 3 &&
      tour.stops.every((stop) => stop.action && stop.duration && stop.tag)
  );
}

function tourToSpeechText(tour: Tour) {
  return [
    tour.intro,
    ...tour.stops.map(stopToSpeechText),
    tour.closing
  ]
    .filter(Boolean)
    .join("\n\n");
}

function stopToSpeechText(stop: TourStop) {
  return `第${stop.order}站，${stop.title}。${stop.action}。${stop.narration}。观察重点：${stop.lookFor}。建议时间：${stop.duration}。游览提示：${stop.tip}。`;
}

function getPrimaryPlaybackLabel(playbackState: PlaybackState, speechSupported: boolean) {
  if (!speechSupported) return "不可用";
  if (playbackState === "playing") return "暂停";
  if (playbackState === "paused") return "继续";
  return "播放";
}

function getPrimaryPlaybackIcon(playbackState: PlaybackState, speechSupported: boolean) {
  if (!speechSupported) return <VolumeX size={18} />;
  return playbackState === "playing" ? <Pause size={18} /> : <Play size={18} />;
}

function pickXiaotuantuVoice(voices: SpeechSynthesisVoice[]) {
  const chineseVoices = voices.filter((voice) => voice.lang.toLowerCase().startsWith("zh"));
  const expressiveVoice = chineseVoices.find((voice) =>
    /xiaoxiao|xiaoyi|xiaobei|xiaoni|huihui|hanhan|female|girl|young|普通话|mandarin/i.test(voice.name)
  );
  return expressiveVoice || chineseVoices[0] || null;
}

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
