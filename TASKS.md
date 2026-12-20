# PRANAV ONE — Implementation Tasks (`TASKS.md`)

## Milestone 1: Setup (Foundation)
- [x] M1.1 Monorepo workspaces (`apps/*`, `packages/shared-types`, `packages/shared-validation`), `.gitignore`, `.editorconfig`, `README.md`
- [x] M1.2 Backend Express 5 + Mongoose connection + `/api/v1/health` + `.env.example`
- [x] M1.3 Mobile Expo 58 white theme starter (`index`, `login`, `otp`) & Admin Next.js 16 starter

## Milestone 2: Database & Core Models
- [x] M2.1 Create `User`, `StudentProfile`, and `AuditLog` Mongoose models with indexes
- [x] M2.2 Create `Course`, `Subject`, `Chapter`, `Lesson`, and `Batch` Mongoose models with indexes
- [ ] M2.3 Create `Enrollment`, `Payment`, and `Coupon` Mongoose models with indexes
- [ ] M2.4 Create `LiveClass`, `Attendance`, `Test`, `Question`, `TestAttempt`, `Assignment`, `Submission`, `Notification`, and `DeviceToken` models

## Milestone 3: Auth & RBAC
- [x] M3.1 Implement Firebase Admin SDK verifier interface + JWT access/refresh token utility
- [x] M3.2 Implement `requireAuth` and `requireRole` middleware + `POST /api/v1/auth/firebase-login`, `/refresh`, `/logout`
- [x] M3.3 Implement `GET/PUT /api/v1/students/me/profile` with Zod validation

## Milestone 4: Core Features
- [ ] M4.1 Admin/Teacher Course, Subject, Chapter, Lesson CRUD APIs + entitlement middleware
- [ ] M4.2 Cloudflare R2 signed upload/download URL service + endpoints
- [ ] M4.3 Razorpay order creation, signature verification, webhook handler, and idempotent enrollment
- [ ] M4.4 LiveKit room token generation, LiveClass CRUD, and server-verified Attendance
- [ ] M4.5 Question bank, server-timed Test runner, scoring, and Assignment submissions
- [ ] M4.6 Mobile Student screens wired to backend (OTP auth, onboarding, Home, Courses, Video/PDF, Live, Tests, Profile)
- [ ] M4.7 Admin & Teacher Web Dashboard pages wired to backend (Auth, Students, Courses, Live, Tests, Payments, Audit Logs)

## Milestone 5: Polish & Security
- [ ] M5.1 FCM device token registration & in-app notifications
- [ ] M5.2 Rate limiting, audit logging across mutations, and seed script
- [ ] M5.3 Unit & integration tests for auth, payments, and test scoring

## Milestone 6: Deploy
- [ ] M6.1 Production env validation, build verification, and deployment checklist
