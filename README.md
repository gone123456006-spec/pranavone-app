# PranavOne App

Monorepo for the PranavOne platform, organized into applications, shared packages, and documentation.

## Repository Structure

```text
pranavone-app/
├── apps/
│   ├── admin/          # Next.js 16 + React 19 admin web dashboard
│   ├── backend/        # Express 5 + Socket.IO + MongoDB + LiveKit API server
│   └── mobile/         # Expo 58 + React Native mobile application
├── packages/
│   ├── shared-types/       # Shared TypeScript interfaces, roles, and API contracts
│   └── shared-validation/  # Shared Zod validation schemas
├── ARCHITECTURE.md         # System architecture, DB collections, and API overview
├── SPEC.md                 # Product specification and MVP scope
├── TASKS.md                # Phased implementation milestones
├── .editorconfig
├── .gitignore
└── package.json        # Root npm workspaces configuration
```

## Prerequisites

- **Node.js** `>= 20` (tested on `v24.x`)
- **npm** `>= 10`
- **MongoDB** (for `apps/backend`)
- **Xcode / Android Studio** (optional, for native mobile builds)

## Getting Started

1. **Install dependencies** (from the repository root):
   ```bash
   npm install
   ```

2. **Configure environment variables**:
   Copy `.env.example` to `.env` in each app you plan to run:
   - `apps/backend/.env.example` -> `apps/backend/.env`
   - `apps/admin/.env.example` -> `apps/admin/.env.local`
   - `apps/mobile/.env.example` -> `apps/mobile/.env`

3. **Run development servers**:
   ```bash
   npm run dev:backend
   npm run dev:admin
   npm run dev:mobile
   ```

## Workspace Scripts

| Script | Description |
| :--- | :--- |
| `npm run dev:backend` | Start the backend API in watch mode |
| `npm run dev:admin` | Start the Next.js admin dashboard |
| `npm run dev:mobile` | Start the Expo development server |
| `npm run build:shared` | Build the shared workspace package |
| `npm run build:backend` | Compile the backend TypeScript source |
| `npm run build:admin` | Build the Next.js admin app |
| `npm run lint` | Run linters for admin and mobile apps |
| `npm run typecheck` | Run TypeScript type checking across all workspaces |
