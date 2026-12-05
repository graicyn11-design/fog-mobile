// Flackle's channel icons are Heroicons names ("FireIcon"); these are the closest icons the app
// has. The picker offers the common ones; anything else falls back by keyword.

const MAP: Record<string, string> = {
  HashtagIcon: "chatbox-outline", ChatBubbleLeftIcon: "chatbubble-outline", ChatBubbleLeftRightIcon: "chatbubbles-outline", ChatBubbleOvalLeftIcon: "chatbubble-outline",
  ChatBubbleOvalLeftEllipsisIcon: "chatbubble-ellipses-outline", ChatBubbleLeftEllipsisIcon: "chatbubble-ellipses-outline", ChatBubbleBottomCenterTextIcon: "chatbox-ellipses-outline",
  EnvelopeIcon: "mail-outline", EnvelopeOpenIcon: "mail-open-outline", InboxIcon: "file-tray-outline", InboxStackIcon: "file-tray-stacked-outline",
  FireIcon: "flame-outline", BoltIcon: "flash-outline", StarIcon: "star-outline", HeartIcon: "heart-outline", SparklesIcon: "sparkles-outline",
  MusicalNoteIcon: "musical-notes-outline", SpeakerWaveIcon: "volume-high-outline", SpeakerXMarkIcon: "volume-mute-outline", MicrophoneIcon: "mic-outline",
  CameraIcon: "camera-outline", PhotoIcon: "image-outline", FilmIcon: "film-outline", VideoCameraIcon: "videocam-outline", VideoCameraSlashIcon: "videocam-off-outline",
  CommandLineIcon: "terminal-outline", CpuChipIcon: "hardware-chip-outline", GlobeAltIcon: "globe-outline", MegaphoneIcon: "megaphone-outline", PaintBrushIcon: "brush-outline",
  RocketLaunchIcon: "rocket-outline", ShieldCheckIcon: "shield-checkmark-outline", TrophyIcon: "trophy-outline", WrenchScrewdriverIcon: "construct-outline",
  BeakerIcon: "flask-outline", BellIcon: "notifications-outline", BellAlertIcon: "notifications-circle-outline", BellSlashIcon: "notifications-off-outline",
  BookOpenIcon: "book-outline", BriefcaseIcon: "briefcase-outline", BugAntIcon: "bug-outline", BuildingOfficeIcon: "business-outline", CakeIcon: "gift-outline",
  CalendarIcon: "calendar-outline", CalendarDaysIcon: "calendar-number-outline", ChartBarIcon: "bar-chart-outline", PresentationChartBarIcon: "stats-chart-outline",
  ClipboardDocumentListIcon: "clipboard-outline", ClockIcon: "time-outline", CloudIcon: "cloud-outline", CubeIcon: "cube-outline", CurrencyDollarIcon: "cash-outline",
  BanknotesIcon: "cash-outline", DevicePhoneMobileIcon: "phone-portrait-outline", DeviceTabletIcon: "tablet-portrait-outline", ComputerDesktopIcon: "desktop-outline",
  DocumentTextIcon: "document-text-outline", FaceSmileIcon: "happy-outline", FaceFrownIcon: "sad-outline", FlagIcon: "flag-outline", FolderIcon: "folder-outline",
  GiftIcon: "gift-outline", HandRaisedIcon: "hand-left-outline", HandThumbUpIcon: "thumbs-up-outline", HandThumbDownIcon: "thumbs-down-outline", HomeIcon: "home-outline",
  KeyIcon: "key-outline", LightBulbIcon: "bulb-outline", LockClosedIcon: "lock-closed-outline", MapPinIcon: "location-outline", MapIcon: "map-outline",
  NewspaperIcon: "newspaper-outline", PaperAirplaneIcon: "paper-plane-outline", PlayIcon: "play-outline", PlayCircleIcon: "play-circle-outline", PauseIcon: "pause-outline",
  StopIcon: "stop-outline", ForwardIcon: "play-forward-outline", BackwardIcon: "play-back-outline", PuzzlePieceIcon: "extension-puzzle-outline", QueueListIcon: "list-outline",
  ServerIcon: "server-outline", SunIcon: "sunny-outline", MoonIcon: "moon-outline", TagIcon: "pricetag-outline", UserGroupIcon: "people-outline", UsersIcon: "people-outline",
  UserIcon: "person-outline", UserCircleIcon: "person-circle-outline", UserPlusIcon: "person-add-outline", IdentificationIcon: "id-card-outline", ArchiveBoxIcon: "archive-outline",
  AcademicCapIcon: "school-outline", ShoppingCartIcon: "cart-outline", TruckIcon: "car-outline", WalletIcon: "wallet-outline", WindowIcon: "browsers-outline",
  BookmarkIcon: "bookmark-outline", TicketIcon: "ticket-outline", CheckBadgeIcon: "ribbon-outline", ShareIcon: "share-social-outline", LifebuoyIcon: "help-buoy-outline",
  QuestionMarkCircleIcon: "help-circle-outline", InformationCircleIcon: "information-circle-outline", ExclamationTriangleIcon: "warning-outline",
  ExclamationCircleIcon: "alert-circle-outline", ShieldExclamationIcon: "shield-outline", PhoneIcon: "call-outline", TvIcon: "tv-outline", RadioIcon: "radio-outline",
  GifIcon: "images-outline", EyeIcon: "eye-outline", EyeSlashIcon: "eye-off-outline", PencilIcon: "pencil-outline", PencilSquareIcon: "create-outline",
  SwatchIcon: "color-palette-outline", EyeDropperIcon: "color-fill-outline", SquaresPlusIcon: "apps-outline", RectangleGroupIcon: "grid-outline",
  RectangleStackIcon: "layers-outline", ViewColumnsIcon: "albums-outline", SignalIcon: "cellular-outline", CodeBracketIcon: "code-slash-outline",
};

/** The app's icon for a Flackle channel icon, or undefined to use the default. */
export function channelIcon(heroicon?: string): string | undefined {
  if (!heroicon) return undefined;
  if (MAP[heroicon]) return MAP[heroicon];
  const k = heroicon.replace(/Icon$/, "").toLowerCase();
  const guess: [RegExp, string][] = [[/chat|bubble/, "chatbubble-outline"], [/user|people/, "people-outline"], [/music|note/, "musical-notes-outline"], [/video|film|camera/, "videocam-outline"], [/doc|book|paper/, "document-text-outline"], [/code|command/, "code-slash-outline"]];
  return guess.find(([re]) => re.test(k))?.[1];
}

/** The icons offered when you edit a channel (Flackle name, app icon). */
export const CHANNEL_ICON_CHOICES = [
  "HashtagIcon", "ChatBubbleLeftRightIcon", "HomeIcon", "MegaphoneIcon", "BellIcon", "FireIcon", "BoltIcon", "StarIcon", "HeartIcon", "SparklesIcon",
  "MusicalNoteIcon", "MicrophoneIcon", "CameraIcon", "PhotoIcon", "FilmIcon", "VideoCameraIcon", "TvIcon", "PlayIcon", "PuzzlePieceIcon", "TrophyIcon",
  "RocketLaunchIcon", "CommandLineIcon", "CodeBracketIcon", "CpuChipIcon", "BugAntIcon", "WrenchScrewdriverIcon", "PaintBrushIcon", "BookOpenIcon", "DocumentTextIcon", "NewspaperIcon",
  "LightBulbIcon", "GlobeAltIcon", "MapIcon", "CalendarIcon", "ChartBarIcon", "UserGroupIcon", "HandRaisedIcon", "ShieldCheckIcon", "LockClosedIcon", "GiftIcon",
  "CakeIcon", "SunIcon", "MoonIcon", "CloudIcon", "TicketIcon", "FlagIcon", "QuestionMarkCircleIcon", "InformationCircleIcon",
].map((name) => ({ name, icon: MAP[name] }));
