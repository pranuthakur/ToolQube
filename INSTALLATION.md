# Installation

## Requirements

- Node.js 20+ (developed on Node 24)
- npm 10+

## Steps

```bash
cd ToolQube
npm install
npm run dev
```

Open http://localhost:3000

## Production

```bash
npm run build
npm start        # serves on port 3000
```

## Notes

- No environment variables or backend required — everything is client-side.
- PDF.js loads its worker from the matching unpkg CDN at runtime (thumbnails &
  PDF→JPG). An internet connection is needed once for fonts/CDN assets; the core
  PDF processing (pdf-lib) is bundled locally.
- The legacy v1 static site lives in `backup-v1/` and is not part of the build.
