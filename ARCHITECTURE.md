# PRANAV ONE — System Architecture (`ARCHITECTURE.md`)

## Stack
- **Mobile (`apps/mobile`)**: Expo 58 + React Native + TypeScript — single codebase for Android & iOS with dev builds for LiveKit & Firebase.
- **Admin/Teacher Web (`apps/admin`)**: Next.js 16 + Tailwind CSS v4 + TypeScript — fast App Router dashboard for desktop and tablet.
- **Backend (`apps/backend`)**: Node.js + Express 5 + TypeScript + Socket.IO — modular monolith REST API + real-time classroom events.
- **Database**: MongoDB Atlas + Mongoose — flexible document schemas with strict indexes and references.
- **Auth & Push**: Firebase Auth (Phone OTP) + Firebase Admin SDK + FCM — verified OTP tokens and mobile push notifications.
- **Media & Live**: Cloudflare R2 (S3-compatible signed URLs) + LiveKit (WebRTC SFU) — scalable media storage and live rooms.
- **Payments**: Razorpay — server-verified orders, signatures, and webhooks.

## Folder Structure
```text
pranavone-app/
├── apps/
│   ├── admin/       # Next.js 16 Admin & Teacher dashboard
│   ├── backend/     # Express 5 modular monolith (config, models, middleware, routes, controllers, services, sockets, utils)
│   └── mobile/      # Expo 58 Student app (src/app, components, constants, hooks)
├── packages/
│   ├── shared-types/       # Shared TS interfaces, roles, status enums
│   └── shared-validation/  # Shared Zod schemas
└── docs/
```

## Database Collections & Relations
- `User` (role: `student` | `teacher` | `admin`, `firebaseUid`, `phone`, `email`)
- `StudentProfile` (`userId` -> `User`, education level, exam target, subjects, language)
- `Course` -> `Subject` (`courseId`) -> `Chapter` (`subjectId`) -> `Lesson` (`chapterId`, R2 keys)
- `Batch` (`courseId`, `teacherIds`), `Enrollment` (`userId`, `courseId`, `batchId`, `paymentId`, `status`)
- `Payment` (`userId`, `courseId`, `razorpayOrderId`, `razorpayPaymentId`, `status`), `Coupon`
- `LiveClass` (`courseId`, `batchId`, `teacherId`, `roomName`, `status`), `Attendance` (`liveClassId`, `userId`, `joinedAt`, `leftAt`)
- `Question` (`subjectId`, `chapterId`), `Test` (`courseId`, `questionIds`), `TestAttempt` (`testId`, `userId`, `answers`, `score`)
- `Assignment` (`lessonId`), `Submission` (`assignmentId`, `userId`), `Notification`, `DeviceToken`, `AuditLog`

## API Endpoints (`/api/v1`)
- `GET /health` — server & DB status
- `POST /auth/firebase-login`, `POST /auth/refresh`, `POST /auth/logout`
- `GET/PUT /students/me/profile`
- `GET/POST/PATCH /courses`, `/subjects`, `/chapters`, `/lessons`, `POST /media/signed-upload`, `GET /media/signed-read`
- `POST /payments/order`, `POST /payments/verify`, `POST /payments/webhook`
- `GET/POST /live-classes`, `POST /live-classes/:id/token`, `POST /live-classes/:id/webhook`
- `GET/POST /tests`, `POST /tests/:id/start`, `POST /tests/:id/submit`, `GET/POST /assignments`
- `GET /admin/users`, `GET /admin/audit-logs`, `GET/POST /notifications`

## Auth Approach
Client authenticates phone OTP via Firebase Auth -> sends Firebase ID token to `/auth/firebase-login` -> backend verifies via Firebase Admin SDK, upserts `User`, and issues short-lived JWT access + refresh tokens enforced by `requireAuth` and `requireRole` middleware.
