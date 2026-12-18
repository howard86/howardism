import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

import { OG_IMAGE_SIZE, SITE_NAME } from "@/app/constants";

const ink = "#0e1218";
const paper = "#f7f3eb";
const brass = "#a47532";

function DraftingSheet() {
  return (
    <svg
      aria-label="Construction drawing of an open book on squared paper"
      height="630"
      role="img"
      style={{ position: "absolute" }}
      width="1200"
    >
      <defs>
        <linearGradient id="ribbon">
          <stop stopColor="#af803c" />
          <stop offset=".5" stopColor="#e7c888" />
          <stop offset="1" stopColor="#bc934b" />
        </linearGradient>
        <linearGradient id="oak" x1="0" x2="1" y1="1" y2="0">
          <stop stopColor="#815638" />
          <stop offset="1" stopColor="#d8b48d" />
        </linearGradient>
        <linearGradient id="light" x1="0" x2="1" y1="1" y2="0">
          <stop stopColor="#e7dac4" />
          <stop offset=".51" stopColor={paper} />
          <stop offset=".74" stopColor="#fffcf4" />
          <stop offset="1" stopColor="#f2eadb" />
        </linearGradient>
      </defs>
      <rect fill="url(#oak)" height="630" width="1200" />
      <path
        d={Array.from(
          { length: 160 },
          (_, row) => `M0 ${row * 4}q180 ${8 * Math.sin(row)} 400 0t400 0 400 0`
        ).join("")}
        fill="none"
        opacity=".16"
        stroke="#573622"
      />
      <rect
        fill="#563f29"
        height="574"
        opacity=".35"
        width="1144"
        x="24"
        y="35"
      />
      <rect fill="#ded0b8" height="574" width="1144" x="26" y="32" />
      <rect fill="url(#light)" height="574" width="1144" x="28" y="28" />
      <g fill="none" stroke={ink}>
        <path
          d={Array.from({ length: 45 }, (_, index) => {
            const vertical = `M${72 + index * 24} 63v504`;
            return index < 22
              ? `${vertical}M72 ${63 + index * 24}h1056`
              : vertical;
          }).join("")}
          opacity=".08"
        />
        <path d="M72 63h1056v504H72z" opacity=".33" />
        <path d="M60 63h24m-12-12v24M1116 63h24m-12-12v24M60 567h24m-12-12v24M1116 567h24m-12-12v24" />
      </g>
      <g fill="none" stroke="#494740" transform="translate(888 315)">
        <circle opacity=".6" r="199" />
        <circle opacity=".35" r="159" strokeDasharray="5 6" />
        <path
          d="M0-228v456M-225 0h450M-184-184l368 368M-184 184l368-368M-143-185v370M143-185v370M-184-143h368M-184 143h368"
          opacity=".4"
        />
        <path
          d="M-164 79v-191Q-78-130 0-86Q78-130 164-112V79Q78 61 0 105Q-78 61-164 79Z"
          fill="#d0b788"
          strokeWidth="3"
        />
        {[0, -4, -8, -12, -16].map((offset) => (
          <path
            d="M-154 66v-186Q-63-139 0-86Q63-139 154-120V66Q63 47 0 100Q-63 47-154 66Z"
            fill={paper}
            key={offset}
            strokeWidth="1.6"
            transform={`translate(0 ${offset})`}
          />
        ))}
        <path
          d="M0-102V84M-154-136L0 84M154-136L0 84M-154 50L0-102 154 50"
          opacity=".4"
        />
        {[0, 15, 30, 45, 60, 75, 90, 105, 120].map((offset) => (
          <path
            d="M-128-100Q-70-105-28-77M28-77Q70-105 128-100"
            key={offset}
            opacity=".7"
            transform={`translate(0 ${offset})`}
          />
        ))}
        <path
          d="M82-135l22-3V82l-11-10-11 14Z"
          fill="url(#ribbon)"
          stroke={brass}
        />
        <path d="M-179 114Q-80 90 0 141Q80 90 179 114M0-200V200" opacity=".5" />
        <circle cy="-199" fill={brass} r="6" stroke="none" />
        <circle cy="199" fill={brass} r="6" stroke="none" />
      </g>
    </svg>
  );
}

export async function renderCard(topic?: {
  kind: "Domain" | "Section";
  title: string;
}) {
  const font = await readFile(
    join(process.cwd(), "src/lib/og/fraunces-latin-600-normal.woff")
  );
  const title = topic?.title ?? SITE_NAME;
  const fontSize = title.length > 15 ? 62 : 76;
  return new ImageResponse(
    <div
      style={{
        display: "flex",
        width: "100%",
        height: "100%",
        fontFamily: "Fraunces",
        color: ink,
      }}
    >
      <DraftingSheet />
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          marginLeft: 120,
          width: 540,
        }}
      >
        <div
          style={{
            fontSize: topic ? fontSize : 94,
            letterSpacing: "-0.045em",
            lineHeight: 1.05,
          }}
        >
          {title}
        </div>
        <div
          style={{
            width: 96,
            height: 4,
            backgroundColor: brass,
            margin: "32px 0 24px",
          }}
        />
        <div style={{ fontSize: 36, color: "#60442c" }}>
          {topic
            ? `${SITE_NAME}  /  ${topic.kind}`
            : "A wiki of notes and essays"}
        </div>
      </div>
    </div>,
    { ...OG_IMAGE_SIZE, fonts: [{ name: "Fraunces", data: font, weight: 600 }] }
  );
}
