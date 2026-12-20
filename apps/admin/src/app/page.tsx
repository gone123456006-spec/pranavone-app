import {
  BookOpen,
  CreditCard,
  FileCheck2,
  GraduationCap,
  Radio,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';

const MODULES = [
  {
    title: 'Courses & Curriculum',
    description: 'Manage Course > Subject > Chapter > Lesson hierarchy and R2 media.',
    icon: BookOpen,
  },
  {
    title: 'Live Classrooms',
    description: 'Schedule and host interactive LiveKit WebRTC classes with attendance.',
    icon: Radio,
  },
  {
    title: 'Tests & Question Bank',
    description: 'Author MCQs, mock exams, DPPs, and server-timed assessments.',
    icon: FileCheck2,
  },
  {
    title: 'Students & Teachers',
    description: 'Manage onboarding profiles, batches, and role-based permissions.',
    icon: Users,
  },
  {
    title: 'Payments & Enrollments',
    description: 'Razorpay orders, verified webhooks, coupons, and refunds.',
    icon: CreditCard,
  },
  {
    title: 'Security & Audit Logs',
    description: 'Firebase token verification, RBAC enforcement, and audit trails.',
    icon: ShieldCheck,
  },
];

export default function AdminDashboardStarter() {
  return (
    <div className="min-h-screen bg-white text-zinc-900">
      <header className="border-b border-zinc-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-zinc-900 text-white">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <p className="text-base font-bold tracking-tight text-zinc-900">
                PRANAV ONE
              </p>
              <p className="text-xs text-zinc-500">Admin &amp; Teacher Portal</p>
            </div>
          </div>

          <span className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 bg-zinc-50 px-3 py-1 text-xs font-medium text-zinc-700">
            <GraduationCap className="h-3.5 w-3.5" />
            Foundation Ready
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-10">
        <section className="mb-10 rounded-2xl border border-zinc-200 bg-zinc-50/70 p-8">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-zinc-500">
            Platform Control Center
          </p>
          <h1 className="max-w-2xl text-3xl font-bold tracking-tight text-zinc-900">
            Admin &amp; Teacher Dashboard
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-zinc-600">
            Unified operations workspace connected to the PRANAV ONE Express + MongoDB
            backend. Authentication, RBAC, and feature modules will be wired in
            upcoming phases.
          </p>
        </section>

        <section>
          <h2 className="mb-4 text-sm font-semibold text-zinc-700">
            Planned Core Modules
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {MODULES.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="rounded-xl border border-zinc-200 bg-white p-5 transition-colors hover:border-zinc-300"
                >
                  <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-zinc-100 text-zinc-900">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="text-sm font-semibold text-zinc-900">
                    {item.title}
                  </h3>
                  <p className="mt-1.5 text-xs leading-5 text-zinc-600">
                    {item.description}
                  </p>
                </div>
              );
            })}
          </div>
        </section>
      </main>
    </div>
  );
}
