"use client";

import { useMemo, useState } from "react";
import { Smile } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

// Curated set — small, dependency-free, searchable by name.
const RAW: Record<string, string> = {
  Smileys:
    "😀 grinning|😃 smiley|😄 smile|😁 grin|😆 laughing|😅 sweat smile|🤣 rofl|😂 joy tears|🙂 slight smile|😉 wink|😊 blush|😇 innocent|🥰 love hearts|😍 heart eyes|🤩 star struck|😘 kiss|😋 yum|😛 tongue|😜 wink tongue|🤪 zany|🤗 hug|🤭 oops|🤫 shush|🤔 thinking|🤐 zipper|😐 neutral|😑 expressionless|😶 no mouth|😏 smirk|😒 unamused|🙄 eye roll|😬 grimace|😌 relieved|😔 pensive|😪 sleepy|😴 sleeping|😷 mask|🤒 sick|🤯 mind blown|🥳 party|😎 cool sunglasses|🤓 nerd|😕 confused|😟 worried|😮 open mouth|😲 astonished|🥺 pleading|😢 cry|😭 sob|😱 scream|😤 triumph|😡 angry|🤬 swearing|💀 skull|🤡 clown|👻 ghost|👽 alien|🤖 robot|💩 poop",
  Gestures:
    "👋 wave|🤚 raised back|✋ hand|🖖 vulcan|👌 ok|🤌 pinched|✌️ victory|🤞 crossed fingers|🤟 love you|🤘 rock|🤙 call me|👈 left|👉 right|👆 up|👇 down|👍 thumbs up|👎 thumbs down|✊ fist|👊 punch|👏 clap|🙌 raised hands|👐 open hands|🤲 palms|🤝 handshake|🙏 pray thanks|✍️ writing|💪 muscle|🫶 heart hands|👀 eyes|🧠 brain",
  Hearts:
    "❤️ red heart|🧡 orange heart|💛 yellow heart|💚 green heart|💙 blue heart|💜 purple heart|🖤 black heart|🤍 white heart|💔 broken heart|❣️ heart exclamation|💕 two hearts|💞 revolving hearts|💓 beating heart|💗 growing heart|💖 sparkling heart|💘 cupid|💝 gift heart|💯 hundred|💢 anger|💥 boom|💫 dizzy|💬 speech|💤 zzz",
  Nature:
    "🐶 dog|🐱 cat|🐭 mouse|🦊 fox|🐻 bear|🐼 panda|🐨 koala|🐯 tiger|🦁 lion|🐮 cow|🐷 pig|🐸 frog|🐵 monkey|🐔 chicken|🐧 penguin|🦄 unicorn|🐝 bee|🦋 butterfly|🌸 blossom|🌹 rose|🌻 sunflower|🌲 tree|🍀 clover|🌈 rainbow|☀️ sun|🌙 moon|⭐ star|🔥 fire|⚡ lightning|❄️ snow|🌊 wave water",
  Food:
    "🍎 apple|🍌 banana|🍉 watermelon|🍓 strawberry|🍑 peach|🍍 pineapple|🥑 avocado|🍕 pizza|🍔 burger|🍟 fries|🌮 taco|🍣 sushi|🍜 noodles|🍩 donut|🍪 cookie|🎂 cake|🍫 chocolate|🍿 popcorn|☕ coffee|🍵 tea|🍺 beer|🍷 wine|🥂 cheers|🧃 juice",
  Objects:
    "🎉 tada party|🎊 confetti|🎁 gift|🎈 balloon|🏆 trophy|⚽ soccer|🏀 basketball|🎮 game|🎧 headphones|🎵 music|📱 phone|💻 laptop|📷 camera|💡 idea bulb|📚 books|✏️ pencil|📌 pin|📎 paperclip|🔒 lock|🔑 key|⏰ alarm|📅 calendar|✈️ plane|🚗 car|🚀 rocket|🏠 home|💰 money|✅ check|❌ cross|⚠️ warning|❓ question|❗ exclamation|✨ sparkles",
};

const CATEGORIES = Object.entries(RAW).map(([name, list]) => ({
  name,
  emojis: list.split("|").map((entry) => {
    const [emoji, ...words] = entry.split(" ");
    return { emoji: emoji!, name: words.join(" ") };
  }),
}));

export function EmojiPicker({ onSelect, disabled }: { onSelect: (emoji: string) => void; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState(CATEGORIES[0]!.name);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return CATEGORIES.find((c) => c.name === category)!.emojis;
    return CATEGORIES.flatMap((c) => c.emojis).filter((e) => e.name.includes(q));
  }, [category, search]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button type="button" variant="ghost" size="icon" aria-label="Insert emoji" disabled={disabled} className="text-muted-foreground">
          <Smile className="size-5" />
        </Button>
      </PopoverTrigger>
      <PopoverContent side="top" align="start" className="w-[min(20rem,calc(100vw-1.5rem))] p-2">
        <input
          autoFocus
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search emoji"
          aria-label="Search emoji"
          className="mb-2 h-8 w-full rounded-lg border border-border bg-muted/50 px-2.5 text-sm outline-none focus:ring-2 focus:ring-ring/40"
        />
        {!search && (
          <div className="mb-2 flex gap-1 overflow-x-auto no-visible-scrollbar">
            {CATEGORIES.map((c) => (
              <button
                key={c.name}
                type="button"
                onClick={() => setCategory(c.name)}
                className={cn(
                  "shrink-0 rounded-md px-2 py-1 text-xs font-medium",
                  category === c.name ? "bg-primary-soft text-primary" : "text-muted-foreground hover:bg-accent",
                )}
              >
                {c.name}
              </button>
            ))}
          </div>
        )}
        <div className="thin-scrollbar grid max-h-56 grid-cols-8 gap-0.5 overflow-y-auto">
          {visible.map((e) => (
            <button
              key={e.emoji + e.name}
              type="button"
              title={e.name}
              aria-label={e.name}
              onClick={() => onSelect(e.emoji)}
              className="flex aspect-square items-center justify-center rounded-md text-xl transition hover:scale-110 hover:bg-accent"
            >
              {e.emoji}
            </button>
          ))}
          {visible.length === 0 && <p className="col-span-8 py-6 text-center text-sm text-muted-foreground">No emoji found</p>}
        </div>
      </PopoverContent>
    </Popover>
  );
}
