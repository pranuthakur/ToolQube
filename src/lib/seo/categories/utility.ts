import type { ToolSeoContent } from "../tool-seo-types";

export const UTILITY_SEO: Record<string, ToolSeoContent> = {
  "password-generator": {
    seoTitle: "Password Generator — Strong Random Passwords",
    metaDescription: "Generate strong random passwords with configurable length and character sets — secure passwords created locally.",
    introduction: "Password Generator creates strong random passwords — with configurable length and character set options (uppercase, lowercase, numbers, symbols) — generated securely in your browser.",
    howToUse: [
      "Set the desired password length.",
      "Choose which character sets to include.",
      "Generate a new password.",
      "Copy the result.",
    ],
    useCases: [
      "Create strong account passwords",
      "Generate unique passwords for each site",
      "Produce passwords meeting complexity rules",
      "Check the strength of any password with [Password Strength Checker](/tools/password-strength-checker) or try a [Secure Passphrase Generator](/tools/secure-passphrase-generator).",
    ],
    faqs: [
      { q: "Is the password truly random?", a: "Yes — generated using browser cryptographic randomness." },
      { q: "Is my password stored anywhere?", a: "No — generation happens locally and nothing is saved." },
      { q: "Can I exclude confusing characters?", a: "Yes — customize which character sets are included." },
    ],
  },
  "password-strength-checker": {
    seoTitle: "Password Strength Checker — Entropy & Tips",
    metaDescription: "Analyze password strength locally with entropy estimates and improvement tips — check how secure your password is.",
    introduction: "Password Strength Checker analyzes a password's strength — estimating entropy and providing specific improvement tips — entirely locally without sending your password anywhere.",
    howToUse: [
      "Type or paste the password to check.",
      "Review the strength analysis.",
      "Read the entropy estimate.",
      "Follow the improvement suggestions.",
    ],
    useCases: [
      "Check if a password is strong enough",
      "Learn how to improve password security",
      "Estimate password entropy",
      "Generate a stronger password with [Password Generator](/tools/password-generator) or a memorable passphrase with [Secure Passphrase Generator](/tools/secure-passphrase-generator).",
    ],
    faqs: [
      { q: "Is my password sent anywhere?", a: "No — analysis runs entirely in your browser." },
      { q: "What does entropy mean?", a: "Entropy measures unpredictability — higher is stronger." },
      { q: "Does length matter?", a: "Yes — longer passwords generally have higher entropy." },
    ],
  },
  "qr-code-generator": {
    seoTitle: "QR Code Generator — Text & URL QR Codes",
    metaDescription: "Create local QR codes for text and URLs and export as PNG or SVG — generate scannable codes online.",
    introduction: "QR Code Generator creates scannable QR codes from text or URLs — exportable as PNG or SVG images — generated locally without uploading your content.",
    howToUse: [
      "Enter the text or URL for the QR code.",
      "Preview the generated code.",
      "Export as PNG or SVG.",
    ],
    useCases: [
      "Create QR codes for URLs",
      "Generate codes for text or contact info",
      "Make scannable codes for marketing",
      "Make a Wi-Fi join code with [Wi-Fi QR Code Generator](/tools/wifi-qr-code-generator) or read a code back with [QR Code Reader](/tools/qr-code-reader).",
    ],
    faqs: [
      { q: "What formats can I export?", a: "PNG and SVG." },
      { q: "Is my data stored?", a: "No — QR codes are generated locally." },
      { q: "Can it encode any text?", a: "Yes — any text or URL can be encoded." },
    ],
  },
  "qr-code-reader": {
    seoTitle: "QR Code Reader — Decode QR From Images",
    metaDescription: "Decode QR codes from images entirely in the browser — scan and read QR codes locally without uploads.",
    introduction: "QR Code Reader decodes QR codes from image files — processing entirely in your browser so the image never leaves your device.",
    howToUse: [
      "Add the image containing a QR code.",
      "Run the decoding.",
      "Read the decoded content.",
    ],
    useCases: [
      "Scan QR codes from saved images",
      "Decode QR codes without a camera",
      "Read QR content from screenshots",
    ],
    faqs: [
      { q: "Does it work with photos?", a: "Yes — it decodes QR codes from image files." },
      { q: "Is my image uploaded?", a: "No — decoding happens locally." },
      { q: "What if the QR is blurry?", a: "Clearer, well-lit images decode more reliably." },
    ],
  },
  "barcode-generator": {
    seoTitle: "Barcode Generator — Code 128, EAN & UPC",
    metaDescription: "Generate Code 128, Code 39, EAN-13, EAN-8 and UPC barcodes as PNG or SVG — create scannable barcodes online.",
    introduction: "Barcode Generator creates scannable barcodes in multiple formats — Code 128, Code 39, EAN-13, EAN-8 and UPC — exportable as PNG or SVG images.",
    howToUse: [
      "Choose the barcode type.",
      "Enter the data to encode.",
      "Preview the barcode.",
      "Export as PNG or SVG.",
    ],
    useCases: [
      "Create product barcodes",
      "Generate UPC/EAN codes for retail",
      "Make Code 128 labels",
    ],
    faqs: [
      { q: "Which barcode types are supported?", a: "Code 128, Code 39, EAN-13, EAN-8 and UPC." },
      { q: "What formats can I export?", a: "PNG and SVG." },
      { q: "Is my data stored?", a: "No — generation is local." },
    ],
  },
  "random-number-generator": {
    seoTitle: "Random Number Generator — Secure Random Integers",
    metaDescription: "Generate unbiased secure random integers with unique and batch options — true random numbers online.",
    introduction: "Random Number Generator creates unbiased random integers using cryptographic randomness — with options for unique values and batch generation for draws and selections.",
    howToUse: [
      "Set the minimum and maximum range.",
      "Choose how many numbers to generate.",
      "Optionally enable unique values.",
      "Generate the random numbers.",
    ],
    useCases: [
      "Pick random numbers for draws",
      "Generate unique random integers",
      "Create random selections",
    ],
    faqs: [
      { q: "Are the numbers truly random?", a: "Yes — cryptographic randomness ensures unbiased results." },
      { q: "Can I get unique numbers?", a: "Yes — unique mode prevents duplicates." },
      { q: "Can I generate batches?", a: "Yes — generate multiple numbers at once." },
    ],
  },
  "random-name-picker": {
    seoTitle: "Random Name Picker — Fair Random Selection",
    metaDescription: "Pick names randomly with or without replacement using secure randomness — fair draws online.",
    introduction: "Random Name Picker selects names randomly from a list you provide — using secure randomness — with options for picking with or without replacement.",
    howToUse: [
      "Enter the list of names.",
      "Choose how many to pick.",
      "Select with or without replacement.",
      "Run the random pick.",
    ],
    useCases: [
      "Pick random winners",
      "Select names for assignments",
      "Draw random participants",
    ],
    faqs: [
      { q: "What's the difference between with and without replacement?", a: "Without replacement, picked names can't be picked again; with replacement they can." },
      { q: "Is the selection fair?", a: "Yes — secure randomness ensures unbiased picks." },
    ],
  },
  "random-team-generator": {
    seoTitle: "Random Team Generator — Balanced Random Teams",
    metaDescription: "Randomly distribute participants into balanced teams with secure shuffling — create fair teams online.",
    introduction: "Random Team Generator distributes a list of participants into balanced teams — using secure shuffling — for fair, unbiased team creation.",
    howToUse: [
      "Enter participant names.",
      "Set the number of teams or team size.",
      "Run the generator.",
      "Review the balanced teams.",
    ],
    useCases: [
      "Create fair sports teams",
      "Divide groups for projects",
      "Randomly assign participants",
    ],
    faqs: [
      { q: "Are teams balanced?", a: "Yes — participants are distributed evenly across teams." },
      { q: "Is the shuffle random?", a: "Yes — secure shuffling ensures fairness." },
    ],
  },
  "decision-wheel": {
    seoTitle: "Decision Wheel — Spin to Choose Randomly",
    metaDescription: "Spin a wheel to randomly choose among custom options with optional removal — fun decision maker online.",
    introduction: "Decision Wheel spins a wheel to randomly select among your custom options — with optional removal of chosen options — for fun or practical decisions.",
    howToUse: [
      "Enter the options for the wheel.",
      "Spin the wheel.",
      "See the selected option.",
      "Optionally remove chosen options.",
    ],
    useCases: [
      "Make random decisions",
      "Pick what to eat or do",
      "Randomly select from options",
    ],
    faqs: [
      { q: "Can I remove options after they're picked?", a: "Yes — optional removal prevents repeats." },
      { q: "Is the spin truly random?", a: "Yes — selection uses secure randomness." },
    ],
  },
  "stopwatch-countdown-timer": {
    seoTitle: "Stopwatch & Countdown Timer — Laps & Timers",
    metaDescription: "Stopwatch with laps and countdown timer with pause and reset — versatile timing tools online.",
    introduction: "Stopwatch & Countdown Timer combines two timing tools — a stopwatch with lap recording and a countdown timer with pause/resume — for all your timing needs.",
    howToUse: [
      "Choose stopwatch or countdown mode.",
      "For countdown, set the duration.",
      "Start, pause and reset as needed.",
      "Record laps on the stopwatch.",
    ],
    useCases: [
      "Time events with a stopwatch",
      "Count down for tasks or cooking",
      "Record lap times",
    ],
    faqs: [
      { q: "Does the countdown have pause?", a: "Yes — pause and resume are supported." },
      { q: "Can I record laps?", a: "Yes — the stopwatch supports lap times." },
    ],
  },
  "pomodoro-timer": {
    seoTitle: "Pomodoro Timer — Focus Sessions & Breaks",
    metaDescription: "Run configurable focus sessions and breaks with a drift-resistant timer — productivity timer online.",
    introduction: "Pomodoro Timer runs configurable focus sessions and breaks — using a drift-resistant timer that stays accurate — for structured productivity work.",
    howToUse: [
      "Set your focus and break durations.",
      "Start the focus session.",
      "Take breaks when prompted.",
      "Repeat cycles as needed.",
    ],
    useCases: [
      "Structure work with Pomodoro technique",
      "Stay focused during tasks",
      "Manage work/break intervals",
      "Track focus sessions alongside a countdown with [Stopwatch & Countdown Timer](/tools/stopwatch-countdown-timer).",
    ],
    faqs: [
      { q: "Can I customize session lengths?", a: "Yes — focus and break durations are configurable." },
      { q: "Does the timer drift?", a: "No — it's drift-resistant and stays accurate." },
    ],
  },
  "world-clock-time-zone-planner": {
    seoTitle: "World Clock & Time Zone Planner — Meeting Planner",
    metaDescription: "Compare current clocks and convert meeting times with daylight-saving awareness — global time planning online.",
    introduction: "World Clock & Time Zone Planner compares current times across world time zones — and converts meeting times with daylight-saving awareness — for scheduling across regions.",
    howToUse: [
      "Add time zones you want to compare.",
      "View current times in each zone.",
      "Enter a meeting time to convert.",
      "Check daylight-saving adjustments.",
    ],
    useCases: [
      "Schedule meetings across time zones",
      "Compare current times globally",
      "Convert times with DST awareness",
    ],
    faqs: [
      { q: "Does it handle daylight saving?", a: "Yes — conversions account for DST changes." },
      { q: "How many zones can I compare?", a: "Add multiple time zones to compare." },
    ],
  },
  "business-days-calculator": {
    seoTitle: "Business Days Calculator — Count & Shift Workdays",
    metaDescription: "Count and shift business days using custom weekends and user-entered holidays — workday math online.",
    introduction: "Business Days Calculator counts business days between dates — or shifts dates forward/backward — using custom weekend definitions and holidays you specify.",
    howToUse: [
      "Enter the start and end dates.",
      "Set your weekend days.",
      "Add any holidays.",
      "Count business days or shift dates.",
    ],
    useCases: [
      "Calculate delivery timelines",
      "Count working days for projects",
      "Find dates excluding weekends",
    ],
    faqs: [
      { q: "Can I customize weekends?", a: "Yes — set which days are non-business days." },
      { q: "Can I add holidays?", a: "Yes — enter specific holiday dates." },
    ],
  },
  "calendar-event-file-generator": {
    seoTitle: "Calendar Event File Generator — iCalendar Events",
    metaDescription: "Create iCalendar event files with time zones, location and optional reminder — add events to calendars.",
    introduction: "Calendar Event File Generator creates iCalendar (.ics) event files — with time zones, location and optional reminders — that import directly into calendar apps.",
    howToUse: [
      "Enter the event title and details.",
      "Set date, time and time zone.",
      "Add location and optional reminder.",
      "Download the .ics file.",
    ],
    useCases: [
      "Create calendar events to share",
      "Generate .ics files for invitations",
      "Add events with reminders to calendars",
    ],
    faqs: [
      { q: "What format is generated?", a: "iCalendar (.ics) format." },
      { q: "Does it support time zones?", a: "Yes — events include time zone information." },
      { q: "Can I add reminders?", a: "Yes — an optional display reminder is supported." },
    ],
  },
  "secure-passphrase-generator": {
    seoTitle: "Secure Passphrase Generator — Memorable Passwords",
    metaDescription: "Create memorable multi-word passwords using a bundled word list and browser cryptography — secure passphrases online.",
    introduction: "Secure Passphrase Generator creates memorable multi-word passphrases — using a bundled word list and browser cryptography — for passwords that are both secure and easy to remember.",
    howToUse: [
      "Set the number of words.",
      "Choose separator options.",
      "Generate a passphrase.",
      "Copy the result.",
    ],
    useCases: [
      "Create memorable strong passwords",
      "Generate passphrases for accounts",
      "Produce secure but recallable credentials",
    ],
    faqs: [
      { q: "Are passphrases secure?", a: "Yes — multiple random words provide high entropy." },
      { q: "Is it truly random?", a: "Yes — browser cryptography ensures secure randomness." },
      { q: "Can I adjust word count?", a: "Yes — choose how many words are included." },
    ],
  },
  "wifi-qr-code-generator": {
    seoTitle: "Wi-Fi QR Code Generator — Share Wi-Fi Instantly",
    metaDescription: "Generate scannable Wi-Fi QR codes with correct escaping — credentials are never stored, share networks easily.",
    introduction: "Wi-Fi QR Code Generator creates scannable QR codes for Wi-Fi networks — with correct credential escaping — so guests can join by scanning, and credentials are never stored.",
    howToUse: [
      "Enter the Wi-Fi network name (SSID).",
      "Enter the password and security type.",
      "Generate the QR code.",
      "Share or print the code.",
    ],
    useCases: [
      "Share Wi-Fi without typing passwords",
      "Create QR codes for guests",
      "Print Wi-Fi access codes",
    ],
    faqs: [
      { q: "Are my Wi-Fi credentials stored?", a: "No — credentials are never stored." },
      { q: "What security types are supported?", a: "Common types like WPA/WPA2 are supported." },
      { q: "How do guests connect?", a: "They scan the QR code with their phone camera." },
    ],
  },
  "vcard-generator": {
    seoTitle: "vCard Generator — Create Contact Files",
    metaDescription: "Build vCard 4.0 contact files with proper field escaping and line folding — share contacts easily.",
    introduction: "vCard Generator builds vCard 4.0 contact files — with proper field escaping and line folding — for creating shareable contact cards that import into address books.",
    howToUse: [
      "Enter the contact details (name, phone, email, etc.).",
      "Review the generated vCard.",
      "Download the .vcf file.",
      "Share or import the contact.",
    ],
    useCases: [
      "Create digital business cards",
      "Generate contact files for sharing",
      "Make vCards for email signatures",
    ],
    faqs: [
      { q: "What version is generated?", a: "vCard 4.0 format." },
      { q: "What fields can I include?", a: "Name, phone, email and other standard contact fields." },
      { q: "How do I use the file?", a: "Download the .vcf and share it — recipients can import it." },
    ],
  },
  "file-checksum-verifier": {
    seoTitle: "File Checksum Verifier — Verify File Integrity",
    metaDescription: "Verify file integrity against SHA checksums with match and mismatch reports — confirm files are unmodified.",
    introduction: "File Checksum Verifier checks a file's SHA checksum against an expected value — reporting match or mismatch — to verify file integrity and detect corruption or tampering.",
    howToUse: [
      "Add the file you want to verify.",
      "Enter the expected SHA checksum.",
      "Run the verification.",
      "Review the match or mismatch result.",
    ],
    useCases: [
      "Verify downloaded files aren't corrupted",
      "Check file integrity after transfer",
      "Confirm files match expected checksums",
    ],
    faqs: [
      { q: "Which hash algorithms are supported?", a: "SHA checksums (SHA-1, SHA-256, SHA-512 as supported)." },
      { q: "Is my file uploaded?", a: "No — checksums are computed locally." },
      { q: "What does a mismatch mean?", a: "The file differs from the expected checksum — possible corruption or modification." },
    ],
  },
  "file-signature-inspector": {
    seoTitle: "File Signature Inspector — Check Magic Bytes",
    metaDescription: "Inspect local file magic bytes and compare probable container type with filename — verify file types.",
    introduction: "File Signature Inspector reads a file's magic bytes — the signature at the start of the file — and compares the probable container type against the filename extension.",
    howToUse: [
      "Add the file you want to inspect.",
      "Run the signature analysis.",
      "Review the detected file type.",
      "Compare with the filename extension.",
    ],
    useCases: [
      "Verify file types match extensions",
      "Detect mismatched or disguised files",
      "Inspect file signatures",
    ],
    faqs: [
      { q: "What are magic bytes?", a: "Signature bytes at the start of a file that identify its type." },
      { q: "Is my file uploaded?", a: "No — inspection is local." },
      { q: "What if type and extension differ?", a: "The tool reports the mismatch — the actual type may differ from the extension." },
    ],
  },
  "bulk-file-renamer": {
    seoTitle: "Bulk File Renamer — Rename Files in Bulk",
    metaDescription: "Preview and package renamed file copies with collision checks and exact bytes — rename multiple files safely.",
    introduction: "Bulk File Renamer applies naming patterns to multiple files — previewing changes with collision checks — then packages renamed copies preserving exact file bytes.",
    howToUse: [
      "Add the files you want to rename.",
      "Set the naming pattern.",
      "Preview the new names.",
      "Download the renamed copies.",
    ],
    useCases: [
      "Rename multiple files at once",
      "Apply consistent naming patterns",
      "Organize files with bulk renaming",
    ],
    faqs: [
      { q: "Does it modify originals?", a: "No — it creates renamed copies, preserving originals." },
      { q: "What if two files would get the same name?", a: "Collision checks warn about duplicate names." },
      { q: "Is file content preserved?", a: "Yes — renamed copies have identical bytes." },
    ],
  },
};
