import {
  Bell,
  BookOpen,
  Boxes,
  Bookmark,
  CircleHelp,
  UserRound as CircleUserRound,
  Calendar,
  Database,
  Landscape,
  History,
  Mic,
  Monitor,
  Plug,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  UserRound,
} from "./menu-symbols";

export const sections = {
  profile: [UserRound, "Profile", "Change your name and photo."],
  account: [CircleUserRound, "Account", "Review your account details"],
  general: [Settings, "General", "Adjust text size, motion and contrast."],
  appearance: [
    Sun,
    "Appearance",
    "Choose a theme and how Ergo displays replies.",
  ],
  notifications: [
    Bell,
    "Notifications",
    "Choose what happens when a reply is ready.",
  ],
  voice: [Mic, "Voice", "Choose a system voice for reading replies aloud."],
  personalization: [
    SlidersHorizontal,
    "Personalization",
    "Choose what Ergo remembers and how it responds.",
  ],
  memory: [Bookmark, "Memory", "Review saved memories and make corrections."],
  history: [
    History,
    "Past memories",
    "Review information that Ergo has stopped using.",
  ],
  data: [Database, "Data controls", "Manage the data in this conversation."],
  engine: [
    Boxes,
    "Models & providers",
    "Connect a provider and choose a default model.",
  ],
  workspace: [
    Monitor,
    "Computer access",
    "Choose where Ergo can work and what it can do.",
  ],
  permissions: [
    ShieldCheck,
    "Tool permissions",
    "Set rules for specific tools, paths and commands.",
  ],
  schedules: [
    Calendar,
    "Scheduled tasks",
    "Manage recurring work on this device.",
  ],
  skills: [BookOpen, "Skills", "Manage instructions for common tasks."],
  connections: [
    Plug,
    "Connections",
    "Connect messaging services and tool servers.",
  ],
  services: [
    Landscape,
    "Image generation",
    "Connect an image generation service.",
  ],
  help: [CircleHelp, "Help", "Keyboard shortcuts and tips for using Ergo."],
} as const;

export type Section = keyof typeof sections;
export const groups: [string, Section[]][] = [
  ["Account", ["account", "profile"]],
  [
    "App",
    ["general", "appearance", "notifications", "voice", "personalization"],
  ],
  ["Data & Privacy", ["memory", "history", "data"]],
  ["Workspace", ["engine", "workspace", "permissions", "schedules"]],
  ["Integrations", ["skills", "connections", "services"]],
  ["Support", ["help"]],
];
