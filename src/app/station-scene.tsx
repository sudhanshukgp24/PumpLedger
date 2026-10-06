"use client";

import { useRef } from "react";
import Image from "next/image";
import { Fuel, ArrowUpRight } from "lucide-react";

/** Decorative editorial photo. Only this bounded card responds to mouse movement. */
export default function StationScene() {
  const scene = useRef<HTMLDivElement>(null);
  return (
    <div
      className="station-scene station-photo"
      aria-hidden="true"
      onPointerMove={(event) => {
        if (
          event.pointerType !== "mouse" ||
          window.matchMedia("(prefers-reduced-motion: reduce)").matches
        )
          return;
        const rect = event.currentTarget.getBoundingClientRect();
        scene.current?.style.setProperty(
          "--scene-x",
          `${((event.clientY - rect.top) / rect.height - 0.5) * -4}deg`,
        );
        scene.current?.style.setProperty(
          "--scene-y",
          `${((event.clientX - rect.left) / rect.width - 0.5) * 5}deg`,
        );
      }}
      onPointerLeave={() => {
        scene.current?.style.setProperty("--scene-x", "0deg");
        scene.current?.style.setProperty("--scene-y", "0deg");
      }}
    >
      <div className="scene-object station-photo-frame" ref={scene}>
        <Image
          src="/images/station-forecourt-v1.webp"
          unoptimized
          alt=""
          fill
          sizes="(max-width: 700px) 240px, (max-width: 1100px) 300px, 520px"
          preload
          className="station-photo-image"
        />
        <div className="station-photo-caption">
          <Fuel size={17} />
          <span>
            Station operations<strong>Every day. One connected view.</strong>
          </span>
          <ArrowUpRight size={16} />
        </div>
      </div>
    </div>
  );
}
