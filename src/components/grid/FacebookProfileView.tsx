"use client";

import { holdScroll } from "@/lib/holdScroll"
import { useEffect, useState } from "react";
import { Camera, Check, Clapperboard, Edit3, Play, User } from "lucide-react";
import type { FacebookPage } from "@/lib/planner/types";
import { FacebookFeedView } from "./FacebookFeedView";
import { LocalMediaImage, LocalMediaVideo } from "./LocalMedia";

const PROFILE_KEY = "ig-curator-profile";

/** The Facebook side of the profile, kept inside the same saved profile as Instagram (so it syncs the same way). */
type FacebookProfile = { name: string; friends: string; bio: string; coverUrl: string; avatarUrl: string };

type SavedProfile = { username?: string; avatarUrl?: string; bio?: string; facebook?: Partial<FacebookProfile> };

function readSaved(): SavedProfile {
  try {
    return JSON.parse(localStorage.getItem(PROFILE_KEY) || "{}") ?? {};
  } catch {
    return {};
  }
}

function facebookFrom(saved: SavedProfile): FacebookProfile {
  const fb = saved.facebook ?? {};
  return {
    // Until it has its own, the Facebook profile starts from the Instagram one
    name: fb.name || saved.username || "Your Name",
    friends: fb.friends ?? "1.2K",
    bio: fb.bio ?? "",
    coverUrl: fb.coverUrl ?? "",
    avatarUrl: fb.avatarUrl || saved.avatarUrl || "",
  };
}

/** A picked photo, shrunk to at most `max` pixels wide, as a data URL. */
async function resizedDataUrl(picked: File, max: number): Promise<string> {
  const { normalizeImageFile } = await import("@/lib/heic");
  const file = await normalizeImageFile(picked);
  const src = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = reject;
    el.src = src;
  });
  const scale = Math.min(1, max / img.width);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  canvas.getContext("2d")?.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/webp", 0.8);
}

const isVideo = (url: string) => url.includes("-video-") || url.startsWith("data:video");

type Tab = "posts" | "photos" | "reels";

/** The Facebook version of the profile: cover photo, profile picture, name and the Facebook pages as posts, photos and reels. */
export function FacebookProfileView({ pages, onOpen, signedIn }: { pages: FacebookPage[]; onOpen: (id: string) => void; signedIn: boolean }) {
  const [profile, setProfile] = useState<FacebookProfile>(() => facebookFrom({}));
  const [editing, setEditing] = useState(false);
  const [tab, setTab] = useState<Tab>("posts");

  useEffect(() => {
    const load = () => setProfile(facebookFrom(readSaved()));
    load();
    window.addEventListener("ig-curator:profile", load);
    return () => window.removeEventListener("ig-curator:profile", load);
  }, []);

  const save = () => {
    const saved = readSaved();
    // The name and picture are kept only if they were changed here; otherwise they keep following Instagram's
    const fallback = facebookFrom({ ...saved, facebook: {} });
    const facebook: Partial<FacebookProfile> = { friends: profile.friends, bio: profile.bio, coverUrl: profile.coverUrl };
    if (profile.name !== fallback.name) facebook.name = profile.name;
    if (profile.avatarUrl !== fallback.avatarUrl) facebook.avatarUrl = profile.avatarUrl;
    localStorage.setItem(PROFILE_KEY, JSON.stringify({ ...saved, facebook }));
    window.dispatchEvent(new Event("ig-curator:profile-saved"));
    setEditing(false);
  };

  const pick = (field: "coverUrl" | "avatarUrl", max: number) => async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const url = await resizedDataUrl(file, max).catch(() => null);
    if (!url) return;
    // A new picture or cover is saved straight away (the other fields still save with Save profile)
    setProfile((p) => ({ ...p, [field]: url }));
    const saved = readSaved();
    localStorage.setItem(PROFILE_KEY, JSON.stringify({ ...saved, facebook: { ...saved.facebook, [field]: url } }));
    window.dispatchEvent(new Event("ig-curator:profile-saved"));
  };

  const photos = pages.flatMap((p) => p.urls.map((url) => ({ url, id: p.id })));
  const reels = pages.filter((p) => p.reel);
  const field = "outline-none bg-zinc-100 border border-zinc-200 focus:border-zinc-900 focus:bg-white rounded-lg px-2 py-1";

  return (
    <div className="bg-white min-h-full">
      {/* Cover photo */}
      <div className="relative">
        <label className={`block aspect-[16/7] bg-gradient-to-br from-zinc-200 to-zinc-300 overflow-hidden ${editing ? "cursor-pointer" : ""}`}>
          {profile.coverUrl && <LocalMediaImage src={profile.coverUrl} alt="" className="w-full h-full object-cover" />}
          {editing && (
            <>
              <input type="file" accept="image/*,.heic,.heif" className="hidden" onChange={pick("coverUrl", 1000)} />
              <span className="absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-md bg-white/90 px-2 py-1 text-[11px] font-semibold text-zinc-900 shadow">
                <Camera size={12} /> {profile.coverUrl ? "Change cover" : "Add cover photo"}
              </span>
            </>
          )}
        </label>
        {/* Profile picture */}
        <label className={`absolute left-4 -bottom-12 w-24 h-24 rounded-full ring-4 ring-white bg-zinc-100 overflow-hidden ${editing ? "cursor-pointer" : ""}`}>
          {profile.avatarUrl ? (
            <LocalMediaImage src={profile.avatarUrl} alt="Profile" className="w-full h-full object-cover" />
          ) : (
            <span className="w-full h-full flex items-center justify-center text-zinc-400">
              <User size={36} />
            </span>
          )}
          {editing && (
            <>
              <input type="file" accept="image/*,.heic,.heif" className="hidden" onChange={pick("avatarUrl", 300)} />
              <span className="absolute inset-0 bg-black/35 flex items-center justify-center text-white">
                <Camera size={18} />
              </span>
            </>
          )}
        </label>
      </div>

      <div className="px-4 pt-14 pb-3 flex flex-col gap-1.5">
        {editing ? (
          <input aria-label="Facebook name" value={profile.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })} className={`${field} text-lg font-bold text-zinc-950`} />
        ) : (
          <h2 className="text-[22px] leading-tight font-bold text-zinc-950 break-words">{profile.name}</h2>
        )}
        <div className="flex items-center gap-1 text-[13px] text-zinc-500">
          {editing ? (
            <input aria-label="Friends" value={profile.friends} onChange={(e) => setProfile({ ...profile, friends: e.target.value })} className={`${field} w-20 text-[13px]`} />
          ) : (
            <span className="font-semibold text-zinc-700">{profile.friends}</span>
          )}
          friends
        </div>
        {editing ? (
          <textarea
            aria-label="Intro"
            value={profile.bio}
            placeholder="Intro (shows under your name)"
            onChange={(e) => setProfile({ ...profile, bio: e.target.value })}
            className={`${field} text-[13px] resize-none h-16`}
          />
        ) : (
          profile.bio && <p className="text-[13px] text-zinc-800 whitespace-pre-line">{profile.bio}</p>
        )}
        {signedIn && (
          <button
            onClick={editing ? save : () => setEditing(true)}
            className={`mt-1.5 h-8 rounded-lg text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              editing ? "bg-zinc-950 text-white hover:bg-black" : "bg-zinc-100 text-zinc-900 hover:bg-zinc-200"
            }`}
          >
            {editing ? <><Check size={14} /> Save profile</> : <><Edit3 size={14} /> Edit profile</>}
          </button>
        )}
      </div>

      {/* Facebook profile tabs */}
      <div className="sticky top-0 z-40 bg-white/90 backdrop-blur-xl border-y border-zinc-100 px-2 py-2 flex gap-1">
        {(
          [
            ["posts", "Posts"],
            ["photos", "Photos"],
            ["reels", "Reels"],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            onClick={(e) => {
              holdScroll(e.currentTarget)
              setTab(value)
            }}
            aria-pressed={tab === value}
            className={`flex-1 h-8 rounded-full text-xs font-semibold cursor-pointer transition-all ${
              tab === value ? "bg-zinc-900 text-white shadow-sm" : "text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "posts" && <FacebookFeedView pages={pages} onOpen={onOpen} name={profile.name} avatarUrl={profile.avatarUrl} />}

      {tab === "photos" &&
        (photos.length ? (
          <div className="grid grid-cols-3 gap-0.5 pb-20">
            {photos.map(({ url, id }, i) => (
              <button key={`${id}-${i}`} onClick={() => onOpen(id)} className="relative aspect-square bg-zinc-100 overflow-hidden cursor-pointer">
                {isVideo(url) ? (
                  <LocalMediaVideo src={url} className="w-full h-full object-cover" muted playsInline />
                ) : (
                  <LocalMediaImage src={url} alt="" className="w-full h-full object-cover" />
                )}
              </button>
            ))}
          </div>
        ) : (
          <Empty title="No photos yet" text="Photos of pages with the Facebook category show here." />
        ))}

      {tab === "reels" &&
        (reels.length ? (
          <div className="grid grid-cols-3 gap-0.5 pb-20">
            {reels.map((p) => (
              <button key={p.id} onClick={() => onOpen(p.id)} className="relative aspect-[9/16] bg-zinc-200 overflow-hidden cursor-pointer" title={p.title}>
                {p.urls[0] &&
                  (isVideo(p.urls[0]) ? (
                    <LocalMediaVideo src={p.urls[0]} className="w-full h-full object-cover" muted playsInline />
                  ) : (
                    <LocalMediaImage src={p.urls[0]} alt="" className="w-full h-full object-cover" />
                  ))}
                <span className="absolute left-1.5 bottom-1.5 text-white drop-shadow">
                  <Play size={14} fill="currentColor" />
                </span>
              </button>
            ))}
          </div>
        ) : (
          <Empty title="No reels yet" text="Pages with both Facebook and Reels ticked show here." icon />
        ))}
    </div>
  );
}

function Empty({ title, text, icon }: { title: string; text: string; icon?: boolean }) {
  return (
    <div className="flex flex-col items-center text-center gap-2 py-16 px-6">
      {icon && <Clapperboard size={22} className="text-zinc-300" />}
      <p className="text-sm font-semibold text-zinc-800">{title}</p>
      <p className="text-xs text-zinc-500">{text}</p>
    </div>
  );
}
