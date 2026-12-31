"use client";

import { memo, useEffect, useRef, useState } from "react";
import { Check, Coffee, Lock, Maximize2, X } from "lucide-react";
import { paintRoomPreview, paintRoomSample } from "@tablefolk/cafe-engine/room-preview";
import {
  isRoomCosmeticCategory, type AvatarConfig, type CosmeticCatalogItem, type PersonalRoomConfig,
} from "@tablefolk/shared";
import { AvatarSvg } from "@tablefolk/ui";
import { getAvatarFrameStyle, getEquippedTitleMeta, withPreviewCosmetic } from "@/lib/cosmeticVisuals";

type RoomArtProps = { config: PersonalRoomConfig; name: string } | { item: CosmeticCatalogItem };

export const RoomArt = memo(function RoomArt(props: RoomArtProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const sample = "item" in props ? props.item : null;
  const config = "config" in props ? props.config : null;
  const name = "name" in props ? props.name : "";
  const width = sample ? 270 : 720;
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    ctx.save();
    ctx.scale(width / 360, width / 360);
    ctx.clearRect(0, 0, 360, 240);
    if (sample) paintRoomSample(ctx, sample);
    else if (config) paintRoomPreview(ctx, config, name);
    ctx.restore();
  }, [sample, config, name, width]);
  return <canvas ref={ref} width={width} height={width * 2 / 3} aria-hidden="true" />;
});

export function Portrait({ config }: { config: AvatarConfig }) {
  return (
    <span className={`style-portrait ${getAvatarFrameStyle(config.frame).containerClass}`}>
      <AvatarSvg config={config} size={144} />
    </span>
  );
}

export function TitleBadge({ id }: { id?: string }) {
  const meta = getEquippedTitleMeta(id);
  if (!meta) return null;
  return <span className="style-title" style={meta.style}><span aria-hidden>{meta.icon}</span>{meta.label}</span>;
}

/** Native top layer keeps focus and Escape inside the enlarged preview. */
export function ArtPreview({ room, name, avatar, item, compact = false }: {
  room?: PersonalRoomConfig;
  name: string;
  avatar?: AvatarConfig;
  item?: CosmeticCatalogItem;
  compact?: boolean;
}) {
  const zoom = useRef<HTMLDialogElement>(null);
  const [opened, setOpened] = useState(false);
  const title = item?.name ?? name;
  const renderArt = () => room ? <RoomArt config={room} name={name} /> : avatar ? (
    <><Portrait config={avatar} /><TitleBadge id={avatar.title} /></>
  ) : null;
  const stage = room ? "room-art" : "portrait-stage";
  return (
    <>
      <button type="button" className={compact ? "preview-link" : `enlarge-art ${stage}`}
        onClick={() => { setOpened(true); zoom.current?.showModal(); }}
        aria-label={compact ? `Preview ${title}` : `Enlarge preview of ${title}`} aria-haspopup="dialog">
        {compact ? <><Maximize2 size={14}/> Preview</> :
          <>{renderArt()}<span className="zoom-mark"><Maximize2 size={14} /></span></>}
      </button>
      <dialog className="art-detail" ref={zoom} aria-label={title}
        onCancel={e => e.stopPropagation()} onKeyDown={e => {
          e.stopPropagation();
          if (e.key === "Escape") {
            e.preventDefault();
            zoom.current?.close();
          }
        }}>
        <div className={stage}>{(!compact || opened) && renderArt()}</div>
        <div className="art-caption">
          <div><h3>{title}</h3>{item && <p>{item.description}</p>}</div>
          <button type="button" aria-label="Close preview" onClick={() => zoom.current?.close()}><X size={19} /></button>
        </div>
      </dialog>
    </>
  );
}

const Sample = memo(function Sample({ item, avatar }: { item: CosmeticCatalogItem; avatar?: AvatarConfig }) {
  if (isRoomCosmeticCategory(item.category)) return <RoomArt item={item} />;
  if (item.category === "title") return <TitleBadge id={item.id} />;
  if (!avatar) return null;
  return <Portrait config={withPreviewCosmetic(avatar, item.category, item.id)} />;
});

export function ItemTile({ item, avatar, selected, active, owned, disabled, onSelect }: {
  item: CosmeticCatalogItem;
  avatar?: AvatarConfig;
  selected: boolean;
  active?: boolean;
  owned: boolean;
  disabled?: boolean;
  onSelect: () => void;
}) {
  return (
    <button type="button" className="style-tile" aria-pressed={selected} disabled={disabled} onClick={onSelect}>
      <span aria-hidden="true" className={`style-sample sample-${item.category}`}>
        <Sample item={item} avatar={avatar} />
      </span>
      <span className="style-name">{item.name}</span>
      <span className="style-cost" data-owned={owned}>
        {active ? <><Check size={14} />{avatar ? "Equipped" : "In use"}</>
          : owned ? item.isStarter ? "Included" : "Owned"
          : <>{!avatar && <Lock size={12} />}<Coffee size={14} />{item.priceBeans.toLocaleString()} Beans</>}
      </span>
    </button>
  );
}
