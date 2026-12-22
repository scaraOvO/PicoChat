import React, { useRef, useState, useEffect } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { LocateFixed } from "lucide-react";
import { api } from "./api.js";

function GeoMap({ point, pick }) {
  const root = useRef(),
    ref = useRef(),
    interactive = !!pick;
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      const map = L.map(root.current, {
        zoomControl: interactive,
        dragging: interactive,
        keyboard: interactive,
        scrollWheelZoom: false,
        doubleClickZoom: interactive,
        touchZoom: interactive,
        boxZoom: interactive,
        minZoom: 2,
      }).setView(point ? [point.lat, point.lon] : [35, 105], point ? 15 : 3);
      map.attributionControl.setPrefix(false);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution:
          '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).addTo(map);
      const dot = L.circleMarker([0, 0], {
        color: "white",
        weight: 3,
        fillColor: "#078b78",
        fillOpacity: 1,
        radius: 9,
        interactive: false,
      });
      ref.current = { map, dot };
      if (point) dot.setLatLng([point.lat, point.lon]).addTo(map);
      if (pick)
        map.on("click", (e) => {
          const { lat, lng } = e.latlng.wrap();
          pick({ lat, lon: lng });
        });
    });
    observer.observe(root.current);
    return () => {
      observer.disconnect();
      ref.current?.map.remove();
      ref.current = null;
    };
  }, [interactive]);
  useEffect(() => {
    if (!point || !ref.current) return;
    const { map, dot } = ref.current,
      pos = [point.lat, point.lon];
    dot.setLatLng(pos).addTo(map);
    map.setView(
      pos,
      point.gps
        ? 16
        : map.getZoom() < 11
          ? Math.min(13, map.getZoom() + 4)
          : map.getZoom(),
      {
        animate: false,
      },
    );
  }, [point?.lat, point?.lon, point?.gps]);
  return (
    <div className={"geo-map " + (interactive ? "picker" : "")} ref={root} />
  );
}
export function PlaceCard({ w }) {
  if (w.kind === "location")
    return (
      <section className="place">
        <GeoMap point={w} />
        <a
          target="_blank"
          rel="noreferrer"
          href={"https://maps.apple.com/?ll=" + w.lat + "," + w.lon}
        >
          {w.title} ↗
        </a>
      </section>
    );
  const [sky, temp, ...detail] = w.forecast ? w.value.split(" · ") : [w.value];
  return (
    <section className="place sky">
      <b>{w.title}</b>
      <div>{sky}</div>
      {temp && <b className="degree">{temp}</b>}
      {detail.join(" · ")}
      {w.forecast && (
        <a target="_blank" rel="noreferrer" href="https://open-meteo.com/">
          Open-Meteo ↗
        </a>
      )}
    </section>
  );
}
export function PlacePicker({ kind, go }) {
  const weather = kind === "weather",
    [point, set] = useState(null),
    [title, name] = useState(""),
    [error, warn] = useState(""),
    [value, show] = useState(""),
    [failed, fail] = useState(false),
    [manual, edit] = useState(""),
    gps = useRef(0);
  function pick(p) {
    gps.current++;
    warn("");
    show("");
    fail(false);
    edit("");
    set(p);
  }
  function locate() {
    const id = ++gps.current;
    warn("定位中…");
    const denied = () => {
      if (id === gps.current) warn("无法定位，请在地图上选点");
    };
    if (!navigator.geolocation) return denied();
    navigator.geolocation.getCurrentPosition(
      ({ coords: c }) => {
        if (id === gps.current)
          pick({ lat: c.latitude, lon: c.longitude, gps: true });
      },
      denied,
      { timeout: 10000, enableHighAccuracy: true },
    );
  }
  useEffect(() => {
    if (!weather || !point) return;
    let active = true;
    const timeout = setTimeout(
      () =>
        api("weather", {
          lat: +point.lat.toFixed(2),
          lon: +point.lon.toFixed(2),
        })
          .then((d) => active && show(d.value))
          .catch(() => active && fail(true)),
      350,
    );
    return () => {
      active = false;
      clearTimeout(timeout);
    };
  }, [weather, point]);
  const body = {
    kind,
    title: title.trim() || (weather ? "当地天气" : "位置"),
    ...(weather
      ? { value: value || manual.trim(), forecast: !!value }
      : { lat: point?.lat, lon: point?.lon }),
  };
  return (
    <div className="place-form">
      <GeoMap point={point} pick={pick} />
      <div className="line">
        <button onClick={locate}>
          <LocateFixed size={17} />
          当前位置
        </button>
        <small>
          {error ||
            (point
              ? point.lat.toFixed(5) + ", " + point.lon.toFixed(5)
              : "点击地图选点")}
        </small>
      </div>
      <input
        placeholder="地点名称（选填）"
        maxLength={80}
        value={title}
        onChange={(e) => name(e.target.value)}
      />
      {weather &&
        point &&
        (value ? (
          <PlaceCard w={body} />
        ) : failed ? (
          <div className="line">
            <input
              maxLength={80}
              placeholder="手动填写天气"
              onChange={(e) => edit(e.target.value)}
            />
            <button onClick={() => pick({ ...point })}>重试</button>
          </div>
        ) : (
          <small>获取天气中…</small>
        ))}
      <button
        className="primary"
        disabled={!point || error === "定位中…" || (weather && !body.value)}
        onClick={() => go(body)}
      >
        发送
      </button>
    </div>
  );
}
