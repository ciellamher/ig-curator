"use client";

import { useEffect, useRef, useState } from "react";
import { Globe, MapPin, MessageCircle, Share2, ThumbsUp, UserPlus } from "lucide-react";
import { formatDate } from "@/lib/planner/dates";
import { FACEBOOK_CAPTION_EVENT, type FacebookEdit, type FacebookPage } from "@/lib/planner/types";
import { facebookHeadline, parseTags } from "@/lib/planner/facebookTags";
import { LocalMediaImage, LocalMediaVideo } from "./LocalMedia";
import { FacebookLayoutGrid } from "./FacebookLayoutGrid";
import { facebookLayoutFor } from "@/lib/planner/facebookLayouts";

const isVideo = (url: string) => url.includes("-video-") || url.startsWith("data:video");

function Media({ url, className }: { url: string; className: string }) {
  return isVideo(url) ? (
    <LocalMediaVideo src={url} className={className} muted playsInline />
  ) : (
    <LocalMediaImage src={url} alt="" className={className} />
  );
}

/** The post's photos in its Facebook layout (the one picked, or the first that fits); past five, the last shows +N. */
function PhotoGrid({ urls, layoutId }: { urls: string[]; layoutId?: string | null }) {
  const layout = facebookLayoutFor(urls.length, layoutId);
  if (!layout) return null;
  const rest = urls.length - layout.tiles.length;
  return (
    <FacebookLayoutGrid layout={layout}>
      {(i) => (
        <>
          {urls[i] ? (
            <Media url={urls[i]} className="absolute inset-0 w-full h-full object-cover bg-zinc-100" />
          ) : (
            <div className="absolute inset-0 bg-zinc-100 flex items-center justify-center text-[11px] font-medium text-zinc-400">Add photo</div>
          )}
          {rest > 0 && i === layout.tiles.length - 1 && (
            <div className="absolute inset-0 bg-black/45 flex items-center justify-center text-white text-2xl font-semibold">+{rest}</div>
          )}
        </>
      )}
    </FacebookLayoutGrid>
  );
}

const saveFacebook = (detail: FacebookEdit) => window.dispatchEvent(new CustomEvent(FACEBOOK_CAPTION_EVENT, { detail }));

/** "Name is with Ana and Bea in Boracay." Tap it to tag people or add a location. */
function Headline({ page, name }: { page: FacebookPage; name: string }) {
  const people = page.with ?? [];
  const place = page.location ?? "";
  const [editing, setEditing] = useState(false);
  const [withText, setWithText] = useState("");
  const [placeText, setPlaceText] = useState("");
  const closed = useRef(true);
  const open = () => {
    closed.current = false;
    setWithText(people.join(", "));
    setPlaceText(place);
    setEditing(true);
  };
  const commit = () => {
    if (closed.current) return;
    closed.current = true;
    setEditing(false);
    const fbWith = parseTags(withText);
    const patch: FacebookEdit["patch"] = {};
    if (fbWith.join("\n") !== people.join("\n")) patch.fbWith = fbWith;
    if (placeText.trim() !== place.trim()) patch.fbLocation = placeText.trim();
    if (Object.keys(patch).length) saveFacebook({ id: page.id, patch });
  };
  const parts = facebookHeadline(people, place);

  if (editing) {
    return (
      <div
        className="flex flex-col gap-1.5 py-1"
        onClick={(e) => e.stopPropagation()}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) commit();
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            closed.current = true;
            setEditing(false);
          }
          if (e.key === "Enter") commit();
        }}
      >
        <div className="text-[13px] font-semibold text-zinc-950 truncate">{name}</div>
        <label className="flex items-center gap-1.5 rounded-lg border border-zinc-300 focus-within:border-zinc-950 px-2 h-8">
          <UserPlus size={13} className="text-zinc-400 shrink-0" />
          <input
            autoFocus
            aria-label="Tag people"
            value={withText}
            onChange={(e) => setWithText(e.target.value)}
            placeholder="With… (Ana, Bea)"
            className="flex-1 min-w-0 bg-transparent outline-none text-[12px] text-zinc-900"
          />
        </label>
        <label className="flex items-center gap-1.5 rounded-lg border border-zinc-300 focus-within:border-zinc-950 px-2 h-8">
          <MapPin size={13} className="text-zinc-400 shrink-0" />
          <input
            aria-label="Location"
            value={placeText}
            onChange={(e) => setPlaceText(e.target.value)}
            placeholder="Boracay, or “at Starbucks”"
            className="flex-1 min-w-0 bg-transparent outline-none text-[12px] text-zinc-900"
          />
        </label>
        <div className="flex items-center justify-between">
          <span className="text-[10px] text-zinc-400">Enter to save · Esc to cancel</span>
          <button type="button" onClick={commit} className="h-6 px-2.5 rounded-full bg-zinc-950 text-white text-[11px] font-semibold cursor-pointer">
            Done
          </button>
        </div>
      </div>
    );
  }
  return (
    <div
      role="button"
      tabIndex={0}
      title="Tag people or add a location"
      onClick={(e) => {
        e.stopPropagation();
        open();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          e.stopPropagation();
          open();
        }
      }}
      className="group/headline -mx-1 px-1 rounded-md text-[13px] leading-snug text-zinc-600 cursor-text hover:bg-zinc-100"
    >
      <span className="font-semibold text-zinc-950">{name}</span>
      {parts.map((part, i) => (
        <span key={i} title={part.others?.join(", ")} className={part.bold ? "font-semibold text-zinc-950" : undefined}>
          {part.text}
        </span>
      ))}
      {!parts.length && (
        <span className="ml-1.5 inline-flex items-center gap-1 text-[11px] text-zinc-400 opacity-0 group-hover/headline:opacity-100 group-focus-visible/headline:opacity-100 transition-opacity">
          <UserPlus size={11} /> <MapPin size={11} /> Tag or add location
        </span>
      )}
    </div>
  );
}

/** The post's caption, editable right here (tap it); saved on its page. The title shows until a caption is written. */
function Caption({ page }: { page: FacebookPage }) {
  const saved = page.caption ?? "";
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(saved);
  useEffect(() => {
    if (!editing) setDraft(saved);
  }, [saved, editing]);
  const commit = () => {
    setEditing(false);
    if (draft.trim() !== saved.trim()) {
      saveFacebook({ id: page.id, patch: { fbCaption: draft } });
    }
  };
  if (editing) {
    return (
      <div className="px-3 py-2" onClick={(e) => e.stopPropagation()}>
        <textarea
          autoFocus
          aria-label="Facebook caption"
          value={draft}
          placeholder={page.title}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              setDraft(saved);
              setEditing(false);
            }
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) e.currentTarget.blur();
          }}
          className="w-full min-h-16 field-sizing-content resize-none rounded-lg border border-zinc-300 focus:border-zinc-950 outline-none p-2 text-[13px] text-zinc-900 bg-white"
        />
        <p className="mt-0.5 text-[10px] text-zinc-400">Saves when you click away · Esc to cancel</p>
      </div>
    );
  }
  return (
    <p
      role="button"
      tabIndex={0}
      title="Edit caption"
      onClick={(e) => {
        e.stopPropagation();
        setEditing(true);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          e.stopPropagation();
          setEditing(true);
        }
      }}
      className={`mx-1.5 my-1 px-1.5 py-1 rounded-md text-[13px] whitespace-pre-wrap break-words cursor-text hover:bg-zinc-100 ${saved ? "text-zinc-900" : "text-zinc-500"}`}
    >
      {saved || page.title}
    </p>
  );
}

/** Pages with the Facebook category, previewed as Facebook posts. Tapping one opens its page in the planner. */
export function FacebookFeedView({
  pages,
  onOpen,
  name: nameProp,
  avatarUrl: avatarProp,
}: {
  pages: FacebookPage[];
  onOpen: (id: string) => void;
  /** The Facebook profile's name and picture (else the Instagram profile's) */
  name?: string;
  avatarUrl?: string;
}) {
  const [profile, setProfile] = useState<{ username?: string; avatarUrl?: string }>({});
  useEffect(() => {
    const load = () => {
      try {
        setProfile(JSON.parse(localStorage.getItem("ig-curator-profile") || "{}") ?? {});
      } catch {}
    };
    load();
    window.addEventListener("ig-curator:profile", load);
    window.addEventListener("ig-curator:profile-saved", load);
    return () => {
      window.removeEventListener("ig-curator:profile", load);
      window.removeEventListener("ig-curator:profile-saved", load);
    };
  }, []);

  if (pages.length === 0) {
    return (
      <div className="flex flex-col items-center text-center gap-2 py-16 px-6">
        <p className="text-sm font-semibold text-zinc-800">No Facebook posts yet</p>
        <p className="text-xs text-zinc-500">Tick Facebook in a page&apos;s Category and it shows here as a Facebook post.</p>
      </div>
    );
  }

  const name = nameProp || profile.username || "You";
  const avatarUrl = avatarProp || profile.avatarUrl;
  return (
    <div className="flex flex-col gap-2 bg-zinc-100 pb-20">
      {pages.map((page) => (
        <article
          key={page.id}
          onClick={() => onOpen(page.id)}
          className="bg-white cursor-pointer hover:bg-zinc-50 transition-colors"
          data-slot-id={page.id}
          data-no-outline
        >
          <header className="flex items-start gap-2 px-3 pt-3">
            {avatarUrl ? (
              <LocalMediaImage src={avatarUrl} alt="" className="w-9 h-9 shrink-0 rounded-full object-cover" />
            ) : (
              <div className="w-9 h-9 shrink-0 rounded-full bg-zinc-300" />
            )}
            <div className="min-w-0 flex-1">
              <Headline page={page} name={name} />
              <div className="flex items-center gap-1 text-[11px] text-zinc-500">
                {page.post ? formatDate(page.post, { weekday: true }) : "Not scheduled"}
                {page.status === "Posted" ? " · Posted" : ""} · <Globe size={10} />
              </div>
            </div>
          </header>
          <Caption page={page} />
          <PhotoGrid urls={page.urls} layoutId={page.layout} />
          <footer className="flex items-center justify-around border-t border-zinc-100 mx-3 py-1.5 text-[12px] font-semibold text-zinc-500">
            <span className="flex items-center gap-1.5">
              <ThumbsUp size={14} /> Like
            </span>
            <span className="flex items-center gap-1.5">
              <MessageCircle size={14} /> Comment
            </span>
            <span className="flex items-center gap-1.5">
              <Share2 size={14} /> Share
            </span>
          </footer>
        </article>
      ))}
    </div>
  );
}
