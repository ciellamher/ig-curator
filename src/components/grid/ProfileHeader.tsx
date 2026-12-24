import { useState, useEffect } from "react";
import { signIn } from "next-auth/react";
import { Plus, ChevronDown, Undo2, Settings, Calendar as CalendarIcon, User, Edit3, Check } from "lucide-react";
import { LocalMediaImage } from "./LocalMedia";

interface ProfileHeaderProps {
  session: any;
  status?: string;
  liveMediaCount?: number;
  onAddRow?: () => void;
  onUndo?: () => void;
  canUndo?: boolean;
}

export function ProfileHeader({ session, status, liveMediaCount = 0, onAddRow, onUndo, canUndo }: ProfileHeaderProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [profile, setProfile] = useState({
    username: session?.user?.name || "your_username",
    followers: "10.5k",
    following: "500",
    bio: "Your Name\nCreative Director ✨\nlinkin.bio/brand",
    avatarUrl: ""
  });

  useEffect(() => {
    if (status === "unauthenticated") {
      localStorage.removeItem("ig-curator-profile");
      setProfile({
        username: "your_username",
        followers: "10.5k",
        following: "500",
        bio: "Your Name\nCreative Director ✨\nlinkin.bio/brand",
        avatarUrl: ""
      });
      return;
    }

    const saved = localStorage.getItem("ig-curator-profile");
    if (saved) {
      try { setProfile(JSON.parse(saved)); } catch(e) {}
    } else {
      setProfile({
        username: session?.user?.name || "your_username",
        followers: "10.5k",
        following: "500",
        bio: "Your Name\nCreative Director ✨\nlinkin.bio/brand",
        avatarUrl: ""
      });
    }
    // Only when who's signed in changes: the session is re-checked whenever the window regains focus (e.g. after
    // the photo picker closes), and reloading then threw away the picture just picked
  }, [session?.user?.email, status]); // eslint-disable-line react-hooks/exhaustive-deps

  // The cloud copy of the profile was loaded (e.g. on a new device)
  useEffect(() => {
    const reload = () => {
      try {
        const saved = localStorage.getItem("ig-curator-profile");
        if (saved) setProfile(JSON.parse(saved));
      } catch {}
    };
    window.addEventListener("ig-curator:profile", reload);
    return () => window.removeEventListener("ig-curator:profile", reload);
  }, []);

  /** Saves the profile in this browser and backs it up to the account (keeping the Facebook profile saved with it) */
  const persist = (next: typeof profile) => {
    let saved: Record<string, unknown> = {};
    try {
      saved = JSON.parse(localStorage.getItem("ig-curator-profile") || "{}") ?? {};
    } catch {}
    localStorage.setItem("ig-curator-profile", JSON.stringify({ ...saved, ...next }));
    window.dispatchEvent(new Event("ig-curator:profile-saved"));
  };

  const saveProfile = () => {
    persist(profile);
    setIsEditing(false);
  };

  const avatarUrl = profile.avatarUrl || session?.user?.image;

  return (
    <div className="w-full bg-white flex flex-col pt-6 sm:pt-2 pb-4 px-4 sm:px-5 select-none">
      {/* Top Bar - Centered Layout */}
      <div className="relative flex items-center justify-center mb-5 min-h-[36px]">
        <div className="absolute left-0 flex items-center gap-3">
          {status === "authenticated" && (
            <button onClick={onAddRow} title="Add Row" className="p-1.5 rounded-full hover:bg-soft-100 transition-colors cursor-pointer text-slate-800">
              <Plus size={22} strokeWidth={2.2} />
            </button>
          )}
          {canUndo && (
            <button onClick={onUndo} title="Undo" className="p-1.5 rounded-full hover:bg-soft-100 transition-colors cursor-pointer text-slate-800">
              <Undo2 size={20} strokeWidth={2.2} />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 cursor-pointer mx-auto z-10">
          {isEditing && status === "authenticated" ? (
            <input 
              value={profile.username}
              onChange={(e) => setProfile({...profile, username: e.target.value})}
              className="font-bold text-sm text-slate-900 tracking-tight text-center outline-none bg-soft-100 border border-soft-200 focus:border-slate-800 focus:bg-white rounded-full px-3 py-1 w-36 transition-all shadow-xs"
            />
          ) : (
            <>
              <span className="font-bold text-base text-zinc-900 tracking-tight max-w-[140px] truncate">{profile.username}</span>
              <ChevronDown size={15} className="text-slate-500" strokeWidth={2.5} />
            </>
          )}
        </div>

        <div className="absolute right-0 flex items-center gap-2">
          {status === "authenticated" && (
            <button 
              onClick={isEditing ? saveProfile : () => setIsEditing(true)} 
              className={`p-2 border rounded-full transition-all cursor-pointer flex items-center justify-center ${isEditing ? "bg-zinc-900 border-zinc-900 text-white" : "bg-soft-100 border-soft-200 text-zinc-800 hover:bg-zinc-900 hover:border-zinc-900 hover:text-white"}`}
              title={isEditing ? "Save Profile" : "Edit Profile"}
            >
              {isEditing ? (
                <Check size={16} strokeWidth={2.5} />
              ) : (
                <Edit3 size={16} strokeWidth={2} />
              )}
            </button>
          )}
          <button className="p-1.5 rounded-full hover:bg-soft-100 transition-colors cursor-pointer text-slate-800" title="Settings">
            <Settings size={20} strokeWidth={2} />
          </button>
        </div>
      </div>

      {/* Stats & Avatar Row */}
      <div className="flex items-center justify-between px-1">
        <div className="relative shrink-0">
          <div 
            className={`w-20 h-20 rounded-full p-[2px] bg-zinc-950 shadow-sm ${isEditing ? 'cursor-pointer hover:opacity-80 transition-opacity' : ''}`}
            onClick={() => {
              if (isEditing) document.getElementById('profile-upload')?.click();
            }}
          >
            <input 
              type="file" 
              id="profile-upload" 
              className="hidden" 
              accept="image/*,.heic,.heif"
              onChange={async (e) => {
                const picked = e.target.files?.[0];
                e.target.value = ""; // picking the same photo again still counts
                if (!picked) return;
                // An iPhone (HEIC) photo becomes a JPEG first, so it can be drawn and shown
                const { normalizeImageFile } = await import("@/lib/heic");
                const file = await normalizeImageFile(picked);
                const reader = new FileReader();
                reader.onload = (e) => {
                  const img = new Image();
                  img.onload = () => {
                    const canvas = document.createElement("canvas");
                    const MAX_SIZE = 200;
                    let width = img.width;
                    let height = img.height;
                    if (width > height) {
                      if (width > MAX_SIZE) {
                        height = Math.round((height * MAX_SIZE) / width);
                        width = MAX_SIZE;
                      }
                    } else {
                      if (height > MAX_SIZE) {
                        width = Math.round((width * MAX_SIZE) / height);
                        height = MAX_SIZE;
                      }
                    }
                    canvas.width = width;
                    canvas.height = height;
                    const ctx = canvas.getContext("2d");
                    ctx?.drawImage(img, 0, 0, width, height);
                    // A new picture is saved straight away (no need to press the check mark)
                    const avatarUrl = canvas.toDataURL("image/webp", 0.8);
                    setProfile((p) => {
                      persist({ ...p, avatarUrl });
                      return { ...p, avatarUrl };
                    });
                  };
                  img.src = e.target?.result as string;
                };
                reader.readAsDataURL(file);
              }}
            />
            <div className="w-full h-full bg-white rounded-full p-[2px] relative overflow-hidden group">
              {avatarUrl ? (
                <LocalMediaImage
                  src={avatarUrl}
                  alt="Profile"
                  className="w-full h-full rounded-full object-cover"
                  fallback={
                    <div className="w-full h-full rounded-full bg-soft-50 flex items-center justify-center">
                      <User size={30} className="text-slate-400" strokeWidth={2} />
                    </div>
                  }
                />
              ) : (
                <div className="w-full h-full rounded-full bg-soft-50 flex items-center justify-center">
                  <User size={30} className="text-slate-400" strokeWidth={2} />
                </div>
              )}
              {isEditing && (
                <div className="absolute inset-0 bg-black/40 flex items-center justify-center text-white opacity-0 group-hover:opacity-100 transition-opacity">
                  <Edit3 size={18} />
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="flex-1 flex justify-around ml-4">
          <div className="flex flex-col items-center">
            <span className="font-extrabold text-slate-900 text-[17px]">{liveMediaCount}</span>
            <span className="text-[12px] text-slate-500 font-medium">posts</span>
          </div>
          <div className="flex flex-col items-center">
            {isEditing ? (
              <input 
                value={profile.followers} 
                onChange={(e) => setProfile({...profile, followers: e.target.value})} 
                className="font-extrabold text-slate-900 text-sm text-center w-16 outline-none bg-soft-100 border border-soft-200 focus:border-slate-800 focus:bg-white rounded-lg px-1.5 py-0.5 transition-all shadow-xs" 
              />
            ) : (
              <span className="font-extrabold text-slate-900 text-[17px]">{profile.followers}</span>
            )}
            <span className="text-[12px] text-slate-500 font-medium">followers</span>
          </div>
          <div className="flex flex-col items-center">
            {isEditing ? (
              <input 
                value={profile.following} 
                onChange={(e) => setProfile({...profile, following: e.target.value})} 
                className="font-extrabold text-slate-900 text-sm text-center w-16 outline-none bg-soft-100 border border-soft-200 focus:border-slate-800 focus:bg-white rounded-lg px-1.5 py-0.5 transition-all shadow-xs" 
              />
            ) : (
              <span className="font-extrabold text-slate-900 text-[17px]">{profile.following}</span>
            )}
            <span className="text-[12px] text-slate-500 font-medium">following</span>
          </div>
        </div>
      </div>
      
      {/* Bio Block */}
      <div className="mt-4 mb-1">
        {isEditing ? (
          <textarea 
            value={profile.bio}
            onChange={(e) => setProfile({...profile, bio: e.target.value})}
            className="w-full text-[13px] text-slate-800 leading-snug tracking-tight font-medium outline-none border border-soft-200 focus:border-slate-800 focus:bg-white rounded-2xl p-3 resize-none h-20 bg-soft-50 transition-all shadow-xs"
          />
        ) : (
          <div className="text-[13px] text-slate-800 leading-snug whitespace-pre-line tracking-tight font-medium px-1">
            {profile.bio}
          </div>
        )}
      </div>
    </div>
  );
}
