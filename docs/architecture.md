# PranavOne Architecture

## Overview

PranavOne is organized as an npm workspaces monorepo with three applications and shared internal packages.

## Applications

- **`apps/backend`**: Express 5 + TypeScript API server with MongoDB (Mongoose), Socket.IO for real-time events, LiveKit server SDK for audio/video rooms, AWS S3 for object storage, Razorpay for payments, and Pino for structured logging.
- **`apps/admin`**: Next.js 16 (App Router) + React 19 + Tailwind CSS v4 admin dashboard using TanStack Query, Zustand, React Hook Form + Zod, Recharts, Socket.IO client, and LiveKit components.
- **`apps/mobile`**: Expo 58 + Expo Router + React Native mobile app using TanStack Query, Zustand, React Hook Form + Zod, Socket.IO client, and LiveKit React Native.

## Shared Packages

- **`packages/shared-types`** (`@pranavone/shared-types`): Shared TypeScript types, API response contracts, and role/status constants consumed across apps.
- **`packages/shared-validation`** (`@pranavone/shared-validation`): Shared Zod validation schemas for auth, pagination, and domain inputs.

## Backend Folder Conventions

- `src/config/`: Environment validation (`env.ts`) and service connections (`database.ts`).
- `src/controllers/`: HTTP request handlers.
- `src/middleware/`: Express middleware (auth, validation, error handling).
- `src/models/`: Mongoose schemas and models.
- `src/routes/`: Express route definitions mounted under `/api/v1`.
- `src/services/`: Business logic and third-party integrations (S3, LiveKit, Razorpay, Mail).
- `src/sockets/`: Socket.IO event handlers and room management.
- `src/utils/`: Shared backend utilities (logger, helpers).
