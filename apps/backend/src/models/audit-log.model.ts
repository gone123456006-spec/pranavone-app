import { type Document, model, Schema, type Types } from 'mongoose';
import type { UserRole } from './user.model';

export interface IAuditLog extends Document {
  actorId: Types.ObjectId;
  actorRole: UserRole;
  action: string;
  resourceType: string;
  resourceId?: string;
  metadata?: Record<string, unknown>;
  ipAddress?: string;
  userAgent?: string;
  createdAt: Date;
}

const auditLogSchema = new Schema<IAuditLog>(
  {
    actorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    actorRole: {
      type: String,
      enum: ['student', 'teacher', 'admin'],
      required: true,
    },
    action: { type: String, required: true, trim: true, maxlength: 80 },
    resourceType: { type: String, required: true, trim: true, maxlength: 60 },
    resourceId: { type: String, trim: true, maxlength: 120 },
    metadata: { type: Schema.Types.Mixed },
    ipAddress: { type: String, trim: true, maxlength: 64 },
    userAgent: { type: String, trim: true, maxlength: 256 },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

auditLogSchema.index({ actorId: 1, createdAt: -1 });
auditLogSchema.index({ resourceType: 1, resourceId: 1, createdAt: -1 });

export const AuditLog = model<IAuditLog>('AuditLog', auditLogSchema);
