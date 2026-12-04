import {
  collection,
  doc,
  setDoc,
  deleteDoc,
  onSnapshot,
  getDocs,
  getDoc,
  writeBatch,
  query,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  Student,
  AttendanceRecord,
  AttendanceCategory,
  LetterheadConfig,
  User,
  UserSessionInfo,
  SharedUploadBatch,
  StudentOrganization,
  SharedAnnouncement,
  AdminPresenceAlert,
} from '../types';
import {
  STUDENTS_XII_1,
  DEFAULT_CATEGORIES,
  DEFAULT_LETTERHEAD,
  DEFAULT_USERS,
} from './storage';

const COLLECTIONS = {
  STUDENTS: 'students',
  ATTENDANCE: 'attendance',
  CATEGORIES: 'categories',
  SETTINGS: 'settings',
};

const USER_DOC_PREFIX = 'usr-';
const UPLOAD_DOC_PREFIX = 'upl-';
const ORG_DOC_PREFIX = 'org-';
const ANN_DOC_PREFIX = 'ann-';
const ALERT_DOC_PREFIX = 'alt-';

function toUserDocId(userId: string): string {
  return userId.startsWith(USER_DOC_PREFIX) ? userId : `${USER_DOC_PREFIX}${userId}`;
}

function toUploadDocId(uploadId: string): string {
  return uploadId.startsWith(UPLOAD_DOC_PREFIX) ? uploadId : `${UPLOAD_DOC_PREFIX}${uploadId}`;
}

function toOrgDocId(orgId: string): string {
  return orgId.startsWith(ORG_DOC_PREFIX) ? orgId : `${ORG_DOC_PREFIX}${orgId}`;
}

function toAnnouncementDocId(annId: string): string {
  return annId.startsWith(ANN_DOC_PREFIX) ? annId : `${ANN_DOC_PREFIX}${annId}`;
}

function toAlertDocId(alertId: string): string {
  return alertId.startsWith(ALERT_DOC_PREFIX) ? alertId : `${ALERT_DOC_PREFIX}${alertId}`;
}

function stripUndefined<T>(obj: T): T {
  if (obj === null || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) {
    return obj.map((item) => stripUndefined(item)) as unknown as T;
  }
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
    if (value !== undefined) {
      result[key] = stripUndefined(value);
    }
  }
  return result as T;
}

async function commitBatchedWrites(
  operations: Array<{ type: 'set'; ref: ReturnType<typeof doc>; data: unknown } | { type: 'delete'; ref: ReturnType<typeof doc> }>
): Promise<void> {
  const CHUNK_SIZE = 400;
  for (let i = 0; i < operations.length; i += CHUNK_SIZE) {
    const chunk = operations.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const op of chunk) {
      if (op.type === 'set') {
        batch.set(op.ref, stripUndefined(op.data));
      } else {
        batch.delete(op.ref);
      }
    }
    await batch.commit();
  }
}

const FIRESTORE_DB_ID =
  (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId ||
  'ai-studio-aplikasipresensi-f9fc9fe7-5669-4e48-9f16-09de6ff4e51e';

type FirestoreRestValue =
  | { stringValue: string }
  | { booleanValue: boolean }
  | { integerValue: string }
  | { doubleValue: number }
  | { nullValue: null }
  | { arrayValue: { values: FirestoreRestValue[] } }
  | { mapValue: { fields: Record<string, FirestoreRestValue> } };

function toFirestoreValue(val: unknown): FirestoreRestValue {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (typeof val === 'string') return { stringValue: val };
  if (Array.isArray(val)) {
    return {
      arrayValue: {
        values: val.filter((v) => v !== undefined).map((v) => toFirestoreValue(v)),
      },
    };
  }
  if (typeof val === 'object') {
    return {
      mapValue: {
        fields: toFirestoreFields(val as Record<string, unknown>),
      },
    };
  }
  return { stringValue: String(val) };
}

export function toFirestoreFields(
  obj: Record<string, unknown>
): Record<string, FirestoreRestValue> {
  const fields: Record<string, FirestoreRestValue> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      fields[k] = toFirestoreValue(v);
    }
  }
  return fields;
}

function buildSettingsRestUrl(docId: string, fieldMasks?: string[]): string {
  const projectId = firebaseConfig.projectId;
  const apiKey = firebaseConfig.apiKey;
  const base = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/${encodeURIComponent(
    FIRESTORE_DB_ID
  )}/documents/settings/${encodeURIComponent(docId)}?key=${encodeURIComponent(apiKey)}`;
  if (!fieldMasks || fieldMasks.length === 0) return base;
  const maskQuery = fieldMasks
    .map((m) => `updateMask.fieldPaths=${encodeURIComponent(m)}`)
    .join('&');
  return `${base}&${maskQuery}`;
}

export const FirestoreService = {
  /**
   * Initialize Firestore collections ONLY on first-ever run (respects intentional deletions afterward).
   */
  async initializeDatabaseIfEmpty(): Promise<void> {
    try {
      // Check existing settings docs (letterhead, system, usr-*, upl-*)
      const settingsSnap = await getDocs(collection(db, COLLECTIONS.SETTINGS));
      const hasAnyUser = settingsSnap.docs.some((d) => d.id.startsWith(USER_DOC_PREFIX));
      if (!hasAnyUser) {
        await commitBatchedWrites(
          DEFAULT_USERS.map((u) => ({
            type: 'set',
            ref: doc(db, COLLECTIONS.SETTINGS, toUserDocId(u.id)),
            data: { ...u, _kind: 'user' },
          }))
        );
      }

      const hasAnyOrg = settingsSnap.docs.some((d) => d.id.startsWith(ORG_DOC_PREFIX));
      if (!hasAnyOrg) {
        const defaultOsis: StudentOrganization = {
          id: 'org-osis',
          name: 'OSIS',
          description: 'Organisasi Siswa Intra Sekolah SMA IT AL ITTIHAD',
          memberStudentIds: [],
          createdAt: new Date().toISOString().split('T')[0],
        };
        await setDoc(doc(db, COLLECTIONS.SETTINGS, 'org-osis'), {
          ...defaultOsis,
          _kind: 'organization',
        });
      }

      const systemRef = doc(db, COLLECTIONS.SETTINGS, 'system');
      const systemSnap = await getDoc(systemRef);

      if (!systemSnap.exists()) {
        const studentsSnapshot = await getDocs(collection(db, COLLECTIONS.STUDENTS));
        if (studentsSnapshot.empty) {
          await commitBatchedWrites(
            STUDENTS_XII_1.map((student) => ({
              type: 'set',
              ref: doc(db, COLLECTIONS.STUDENTS, student.id),
              data: student,
            }))
          );
        }

        const categoriesSnapshot = await getDocs(collection(db, COLLECTIONS.CATEGORIES));
        if (categoriesSnapshot.empty) {
          await commitBatchedWrites(
            DEFAULT_CATEGORIES.map((category) => ({
              type: 'set',
              ref: doc(db, COLLECTIONS.CATEGORIES, category.id),
              data: category,
            }))
          );
        }

        const letterheadRef = doc(db, COLLECTIONS.SETTINGS, 'letterhead');
        const letterheadSnap = await getDoc(letterheadRef);
        if (!letterheadSnap.exists()) {
          await setDoc(letterheadRef, stripUndefined(DEFAULT_LETTERHEAD));
        }

        await setDoc(systemRef, {
          initialized: true,
          seededAt: new Date().toISOString(),
          school: 'SMA IT AL ITTIHAD',
        });
      }
    } catch (error) {
      console.warn('Initial Firestore seed note:', error);
    }
  },

  /**
   * Real-time listener for students collection
   */
  subscribeStudents(callback: (students: Student[]) => void): () => void {
    const colRef = collection(db, COLLECTIONS.STUDENTS);
    return onSnapshot(
      colRef,
      (snapshot) => {
        const students: Student[] = [];
        snapshot.forEach((d) => {
          students.push(d.data() as Student);
        });
        students.sort((a, b) => (a.nis < b.nis ? -1 : a.nis > b.nis ? 1 : 0));
        callback(students);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, COLLECTIONS.STUDENTS);
      }
    );
  },

  /**
   * Real-time listener for attendance records
   */
  subscribeAttendance(callback: (records: AttendanceRecord[]) => void): () => void {
    const colRef = collection(db, COLLECTIONS.ATTENDANCE);
    return onSnapshot(
      colRef,
      (snapshot) => {
        const records: AttendanceRecord[] = [];
        snapshot.forEach((d) => {
          records.push(d.data() as AttendanceRecord);
        });
        records.sort((a, b) => {
          const dtA = `${a.date} ${a.time}`;
          const dtB = `${b.date} ${b.time}`;
          return dtB < dtA ? -1 : dtB > dtA ? 1 : 0;
        });
        callback(records);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, COLLECTIONS.ATTENDANCE);
      }
    );
  },

  /**
   * Real-time listener for categories
   */
  subscribeCategories(callback: (categories: AttendanceCategory[]) => void): () => void {
    const colRef = collection(db, COLLECTIONS.CATEGORIES);
    return onSnapshot(
      colRef,
      (snapshot) => {
        const categories: AttendanceCategory[] = [];
        snapshot.forEach((d) => {
          categories.push(d.data() as AttendanceCategory);
        });
        callback(categories);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, COLLECTIONS.CATEGORIES);
      }
    );
  },

  /**
   * Real-time listener for admin/operator accounts (stored in settings/usr-*)
   */
  subscribeUsers(callback: (users: User[]) => void): () => void {
    const colRef = collection(db, COLLECTIONS.SETTINGS);
    return onSnapshot(
      colRef,
      (snapshot) => {
        const users: User[] = [];
        snapshot.forEach((d) => {
          if (d.id.startsWith(USER_DOC_PREFIX)) {
            const raw = d.data() as User & { _kind?: string };
            const { _kind, ...userObj } = raw;
            void _kind;
            users.push(userObj);
          }
        });
        callback(users);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, COLLECTIONS.SETTINGS);
      }
    );
  },

  /**
   * Real-time listener for shared uploads (stored in settings/upl-*)
   */
  subscribeUploads(callback: (uploads: SharedUploadBatch[]) => void): () => void {
    const colRef = collection(db, COLLECTIONS.SETTINGS);
    return onSnapshot(
      colRef,
      (snapshot) => {
        const uploads: SharedUploadBatch[] = [];
        snapshot.forEach((d) => {
          if (d.id.startsWith(UPLOAD_DOC_PREFIX)) {
            const raw = d.data() as SharedUploadBatch & { _kind?: string };
            const { _kind, ...uploadObj } = raw;
            void _kind;
            uploads.push(uploadObj);
          }
        });
        uploads.sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));
        callback(uploads);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, COLLECTIONS.SETTINGS);
      }
    );
  },

  /**
   * Real-time listener for student organizations (OSIS, etc., stored in settings/org-*)
   */
  subscribeOrganizations(callback: (orgs: StudentOrganization[]) => void): () => void {
    const colRef = collection(db, COLLECTIONS.SETTINGS);
    return onSnapshot(
      colRef,
      (snapshot) => {
        const orgs: StudentOrganization[] = [];
        snapshot.forEach((d) => {
          if (d.id.startsWith(ORG_DOC_PREFIX)) {
            const raw = d.data() as StudentOrganization & { _kind?: string };
            const { _kind, ...orgObj } = raw;
            void _kind;
            orgs.push({
              ...orgObj,
              memberStudentIds: Array.isArray(orgObj.memberStudentIds) ? orgObj.memberStudentIds : [],
            });
          }
        });
        orgs.sort((a, b) => a.name.localeCompare(b.name));
        callback(orgs);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, COLLECTIONS.SETTINGS);
      }
    );
  },

  /**
   * Real-time listener for shared announcements & notes (stored in settings/ann-*)
   */
  subscribeAnnouncements(callback: (items: SharedAnnouncement[]) => void): () => void {
    const colRef = collection(db, COLLECTIONS.SETTINGS);
    return onSnapshot(
      colRef,
      (snapshot) => {
        const items: SharedAnnouncement[] = [];
        snapshot.forEach((d) => {
          if (d.id.startsWith(ANN_DOC_PREFIX)) {
            const raw = d.data() as SharedAnnouncement & { _kind?: string };
            const { _kind, ...annObj } = raw;
            void _kind;
            items.push(annObj);
          }
        });
        items.sort((a, b) => {
          if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
          return (b.createdAt || '').localeCompare(a.createdAt || '');
        });
        callback(items);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, COLLECTIONS.SETTINGS);
      }
    );
  },

  /**
   * Real-time listener for admin supervision alerts (stored in settings/alt-*)
   */
  subscribePresenceAlerts(callback: (alerts: AdminPresenceAlert[]) => void): () => void {
    const colRef = collection(db, COLLECTIONS.SETTINGS);
    return onSnapshot(
      colRef,
      (snapshot) => {
        const alerts: AdminPresenceAlert[] = [];
        snapshot.forEach((d) => {
          if (d.id.startsWith(ALERT_DOC_PREFIX)) {
            const raw = d.data() as AdminPresenceAlert & { _kind?: string };
            const { _kind, ...alertObj } = raw;
            void _kind;
            alerts.push(alertObj);
          }
        });
        alerts.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        callback(alerts.slice(0, 80));
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, COLLECTIONS.SETTINGS);
      }
    );
  },

  /**
   * Real-time listener for Letterhead
   */
  subscribeLetterhead(callback: (letterhead: LetterheadConfig) => void): () => void {
    const docRef = doc(db, COLLECTIONS.SETTINGS, 'letterhead');
    return onSnapshot(
      docRef,
      (snapshot) => {
        if (snapshot.exists()) {
          callback(snapshot.data() as LetterheadConfig);
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, `${COLLECTIONS.SETTINGS}/letterhead`);
      }
    );
  },

  /**
   * Save or update student
   */
  async saveStudent(student: Student): Promise<void> {
    try {
      await setDoc(doc(db, COLLECTIONS.STUDENTS, student.id), stripUndefined(student));
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `${COLLECTIONS.STUDENTS}/${student.id}`);
    }
  },

  /**
   * Batch save students (atomic upload synchronization)
   */
  async batchSaveStudents(students: Student[]): Promise<void> {
    try {
      await commitBatchedWrites(
        students.map((student) => ({
          type: 'set',
          ref: doc(db, COLLECTIONS.STUDENTS, student.id),
          data: student,
        }))
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, COLLECTIONS.STUDENTS);
    }
  },

  /**
   * Delete student + cascade delete associated attendance logs
   */
  async deleteStudent(studentId: string): Promise<void> {
    try {
      const ops: Array<{ type: 'delete'; ref: ReturnType<typeof doc> }> = [
        { type: 'delete', ref: doc(db, COLLECTIONS.STUDENTS, studentId) },
      ];
      const attSnap = await getDocs(
        query(collection(db, COLLECTIONS.ATTENDANCE), where('studentId', '==', studentId))
      );
      attSnap.forEach((d) => {
        ops.push({ type: 'delete', ref: d.ref });
      });
      await commitBatchedWrites(ops);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `${COLLECTIONS.STUDENTS}/${studentId}`);
    }
  },

  /**
   * Batch delete selected students + their attendance records
   */
  async deleteStudentsByIds(studentIds: string[]): Promise<void> {
    try {
      if (studentIds.length === 0) return;
      const idSet = new Set(studentIds);
      const ops: Array<{ type: 'delete'; ref: ReturnType<typeof doc> }> = studentIds.map((id) => ({
        type: 'delete',
        ref: doc(db, COLLECTIONS.STUDENTS, id),
      }));

      const attSnap = await getDocs(collection(db, COLLECTIONS.ATTENDANCE));
      attSnap.forEach((d) => {
        const data = d.data() as AttendanceRecord;
        if (idSet.has(data.studentId)) {
          ops.push({ type: 'delete', ref: d.ref });
        }
      });

      await commitBatchedWrites(ops);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, COLLECTIONS.STUDENTS);
    }
  },

  /**
   * Clear all students + attendance
   */
  async clearStudentsData(): Promise<void> {
    try {
      const [studentsSnap, attSnap] = await Promise.all([
        getDocs(collection(db, COLLECTIONS.STUDENTS)),
        getDocs(collection(db, COLLECTIONS.ATTENDANCE)),
      ]);
      const ops: Array<{ type: 'delete'; ref: ReturnType<typeof doc> }> = [];
      studentsSnap.forEach((d) => ops.push({ type: 'delete', ref: d.ref }));
      attSnap.forEach((d) => ops.push({ type: 'delete', ref: d.ref }));
      await commitBatchedWrites(ops);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, COLLECTIONS.STUDENTS);
    }
  },

  /**
   * Save or update attendance record
   */
  async saveAttendanceRecord(record: AttendanceRecord): Promise<void> {
    try {
      await setDoc(doc(db, COLLECTIONS.ATTENDANCE, record.id), stripUndefined(record));
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `${COLLECTIONS.ATTENDANCE}/${record.id}`);
    }
  },

  /**
   * Batch save attendance records
   */
  async batchSaveAttendanceRecords(records: AttendanceRecord[]): Promise<void> {
    try {
      await commitBatchedWrites(
        records.map((record) => ({
          type: 'set',
          ref: doc(db, COLLECTIONS.ATTENDANCE, record.id),
          data: record,
        }))
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, COLLECTIONS.ATTENDANCE);
    }
  },

  /**
   * Delete attendance record
   */
  async deleteAttendanceRecord(recordId: string): Promise<void> {
    try {
      await deleteDoc(doc(db, COLLECTIONS.ATTENDANCE, recordId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `${COLLECTIONS.ATTENDANCE}/${recordId}`);
    }
  },

  /**
   * Batch delete selected attendance records
   */
  async deleteAttendanceByIds(recordIds: string[]): Promise<void> {
    try {
      if (recordIds.length === 0) return;
      await commitBatchedWrites(
        recordIds.map((id) => ({
          type: 'delete',
          ref: doc(db, COLLECTIONS.ATTENDANCE, id),
        }))
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, COLLECTIONS.ATTENDANCE);
    }
  },

  /**
   * Clear all attendance data
   */
  async clearAttendanceData(): Promise<void> {
    try {
      const snap = await getDocs(collection(db, COLLECTIONS.ATTENDANCE));
      await commitBatchedWrites(
        snap.docs.map((d) => ({
          type: 'delete',
          ref: d.ref,
        }))
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, COLLECTIONS.ATTENDANCE);
    }
  },

  /**
   * Save category
   */
  async saveCategory(category: AttendanceCategory): Promise<void> {
    try {
      await setDoc(doc(db, COLLECTIONS.CATEGORIES, category.id), stripUndefined(category));
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `${COLLECTIONS.CATEGORIES}/${category.id}`);
    }
  },

  /**
   * Delete category
   */
  async deleteCategory(categoryId: string): Promise<void> {
    try {
      await deleteDoc(doc(db, COLLECTIONS.CATEGORIES, categoryId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `${COLLECTIONS.CATEGORIES}/${categoryId}`);
    }
  },

  /**
   * Save or update user account
   */
  async saveUser(user: User): Promise<void> {
    const docId = toUserDocId(user.id);
    try {
      await setDoc(doc(db, COLLECTIONS.SETTINGS, docId), stripUndefined({ ...user, _kind: 'user' }));
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `${COLLECTIONS.SETTINGS}/${docId}`);
    }
  },

  /**
   * Update user online presence fields atomically without overwriting permissions/password
   */
  async updateUserPresence(
    userId: string,
    presence: {
      isOnline: boolean;
      lastSeenAt: string;
      lastLoginAt?: string;
      activeSessionId?: string;
      isSplitScreen?: boolean;
      currentTab?: string;
      currentTabLabel?: string;
      activeSessions?: Record<string, UserSessionInfo>;
    }
  ): Promise<void> {
    const docId = toUserDocId(userId);
    try {
      await setDoc(
        doc(db, COLLECTIONS.SETTINGS, docId),
        stripUndefined({ ...presence, _kind: 'user' }),
        { merge: true }
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `${COLLECTIONS.SETTINGS}/${docId}`);
    }
  },

  /**
   * Keepalive REST update for user presence when tab/browser is closing or losing focus
   */
  updateUserPresenceKeepalive(
    userId: string,
    presence: {
      isOnline: boolean;
      lastSeenAt: string;
      activeSessionId?: string;
      isSplitScreen?: boolean;
      currentTab?: string;
      currentTabLabel?: string;
      sessionId?: string;
      sessionInfo?: UserSessionInfo;
    }
  ): void {
    if (typeof fetch === 'undefined') return;
    const docId = toUserDocId(userId);
    const payload: Record<string, unknown> = {
      isOnline: presence.isOnline,
      isSplitScreen: Boolean(presence.isSplitScreen),
      lastSeenAt: presence.lastSeenAt,
      _kind: 'user',
    };
    const masks = ['isOnline', 'isSplitScreen', 'lastSeenAt', '_kind'];

    if (presence.activeSessionId) {
      payload.activeSessionId = presence.activeSessionId;
      masks.push('activeSessionId');
    }
    if (presence.currentTab) {
      payload.currentTab = presence.currentTab;
      masks.push('currentTab');
    }
    if (presence.currentTabLabel) {
      payload.currentTabLabel = presence.currentTabLabel;
      masks.push('currentTabLabel');
    }
    if (presence.sessionId && presence.sessionInfo) {
      payload.activeSessions = {
        [presence.sessionId]: presence.sessionInfo,
      };
      const safeSegment = /^[A-Za-z_][A-Za-z0-9_]*$/.test(presence.sessionId)
        ? presence.sessionId
        : `\`${presence.sessionId}\``;
      masks.push(`activeSessions.${safeSegment}`);
    }

    try {
      fetch(buildSettingsRestUrl(docId, masks), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields: toFirestoreFields(stripUndefined(payload)) }),
        keepalive: true,
      }).catch(() => {});
    } catch {
      // Best-effort keepalive write
    }
  },

  /**
   * Keepalive REST write for supervision alerts during pagehide / beforeunload / tab close
   */
  savePresenceAlertKeepalive(alert: AdminPresenceAlert): void {
    if (typeof fetch === 'undefined') return;
    const docId = toAlertDocId(alert.id);
    try {
      fetch(buildSettingsRestUrl(docId), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fields: toFirestoreFields(stripUndefined({ ...alert, _kind: 'alert' })),
        }),
        keepalive: true,
      }).catch(() => {});
    } catch {
      // Best-effort keepalive write
    }
  },

  /**
   * Save presence / split-screen / dual-login alert for Super Admin
   */
  async savePresenceAlert(alert: AdminPresenceAlert): Promise<void> {
    const docId = toAlertDocId(alert.id);
    try {
      await setDoc(
        doc(db, COLLECTIONS.SETTINGS, docId),
        stripUndefined({ ...alert, _kind: 'alert' })
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `${COLLECTIONS.SETTINGS}/${docId}`);
    }
  },

  /**
   * Mark all presence alerts as read
   */
  async markAllPresenceAlertsRead(alerts: AdminPresenceAlert[]): Promise<void> {
    const unread = alerts.filter((a) => !a.isRead);
    if (unread.length === 0) return;
    try {
      await commitBatchedWrites(
        unread.map((a) => ({
          type: 'set',
          ref: doc(db, COLLECTIONS.SETTINGS, toAlertDocId(a.id)),
          data: { ...a, isRead: true, _kind: 'alert' },
        }))
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, COLLECTIONS.SETTINGS);
    }
  },

  /**
   * Clear all presence alerts
   */
  async clearPresenceAlerts(): Promise<void> {
    try {
      const snap = await getDocs(collection(db, COLLECTIONS.SETTINGS));
      const ops: Array<{ type: 'delete'; ref: ReturnType<typeof doc> }> = [];
      snap.forEach((d) => {
        if (d.id.startsWith(ALERT_DOC_PREFIX)) {
          ops.push({ type: 'delete', ref: d.ref });
        }
      });
      await commitBatchedWrites(ops);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, COLLECTIONS.SETTINGS);
    }
  },

  /**
   * Delete user account
   */
  async deleteUser(userId: string): Promise<void> {
    const docId = toUserDocId(userId);
    try {
      await deleteDoc(doc(db, COLLECTIONS.SETTINGS, docId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `${COLLECTIONS.SETTINGS}/${docId}`);
    }
  },

  /**
   * Save shared upload batch log
   */
  async saveUploadBatch(batch: SharedUploadBatch): Promise<void> {
    const docId = toUploadDocId(batch.id);
    try {
      await setDoc(doc(db, COLLECTIONS.SETTINGS, docId), stripUndefined({ ...batch, _kind: 'upload' }));
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `${COLLECTIONS.SETTINGS}/${docId}`);
    }
  },

  /**
   * Delete shared upload batch (optionally also removes all linked student/attendance records)
   */
  async deleteUploadBatch(upload: SharedUploadBatch, removeLinkedRecords: boolean): Promise<void> {
    const docId = toUploadDocId(upload.id);
    try {
      if (removeLinkedRecords && upload.targetIds && upload.targetIds.length > 0) {
        if (upload.dataType === 'students') {
          await this.deleteStudentsByIds(upload.targetIds);
        } else if (upload.dataType === 'attendance') {
          await this.deleteAttendanceByIds(upload.targetIds);
        }
      }
      await deleteDoc(doc(db, COLLECTIONS.SETTINGS, docId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `${COLLECTIONS.SETTINGS}/${docId}`);
    }
  },

  /**
   * Save or update student organization (OSIS, etc.)
   */
  async saveOrganization(org: StudentOrganization): Promise<void> {
    const docId = toOrgDocId(org.id);
    try {
      await setDoc(doc(db, COLLECTIONS.SETTINGS, docId), stripUndefined({ ...org, _kind: 'organization' }));
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `${COLLECTIONS.SETTINGS}/${docId}`);
    }
  },

  /**
   * Delete student organization
   */
  async deleteOrganization(orgId: string): Promise<void> {
    const docId = toOrgDocId(orgId);
    try {
      await deleteDoc(doc(db, COLLECTIONS.SETTINGS, docId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `${COLLECTIONS.SETTINGS}/${docId}`);
    }
  },

  /**
   * Save or update shared announcement / note
   */
  async saveAnnouncement(announcement: SharedAnnouncement): Promise<void> {
    const docId = toAnnouncementDocId(announcement.id);
    try {
      await setDoc(
        doc(db, COLLECTIONS.SETTINGS, docId),
        stripUndefined({ ...announcement, _kind: 'announcement' })
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `${COLLECTIONS.SETTINGS}/${docId}`);
    }
  },

  /**
   * Delete shared announcement / note
   */
  async deleteAnnouncement(annId: string): Promise<void> {
    const docId = toAnnouncementDocId(annId);
    try {
      await deleteDoc(doc(db, COLLECTIONS.SETTINGS, docId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `${COLLECTIONS.SETTINGS}/${docId}`);
    }
  },

  /**
   * Save letterhead configuration
   */
  async saveLetterhead(letterhead: LetterheadConfig): Promise<void> {
    try {
      await setDoc(doc(db, COLLECTIONS.SETTINGS, 'letterhead'), stripUndefined(letterhead));
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `${COLLECTIONS.SETTINGS}/letterhead`);
    }
  },

  /**
   * Restore initial SMA IT AL ITTIHAD XII 1 database (students, categories, letterhead; clean attendance & uploads)
   */
  async resetDatabaseToFactory(): Promise<void> {
    try {
      const [studentsSnap, attSnap, catsSnap, settingsSnap] = await Promise.all([
        getDocs(collection(db, COLLECTIONS.STUDENTS)),
        getDocs(collection(db, COLLECTIONS.ATTENDANCE)),
        getDocs(collection(db, COLLECTIONS.CATEGORIES)),
        getDocs(collection(db, COLLECTIONS.SETTINGS)),
      ]);

      const ops: Array<
        { type: 'set'; ref: ReturnType<typeof doc>; data: unknown } | { type: 'delete'; ref: ReturnType<typeof doc> }
      > = [];

      studentsSnap.forEach((d) => ops.push({ type: 'delete', ref: d.ref }));
      attSnap.forEach((d) => ops.push({ type: 'delete', ref: d.ref }));
      catsSnap.forEach((d) => ops.push({ type: 'delete', ref: d.ref }));
      settingsSnap.forEach((d) => {
        if (d.id.startsWith(UPLOAD_DOC_PREFIX)) {
          ops.push({ type: 'delete', ref: d.ref });
        }
      });

      STUDENTS_XII_1.forEach((s) =>
        ops.push({ type: 'set', ref: doc(db, COLLECTIONS.STUDENTS, s.id), data: s })
      );
      DEFAULT_CATEGORIES.forEach((c) =>
        ops.push({ type: 'set', ref: doc(db, COLLECTIONS.CATEGORIES, c.id), data: c })
      );
      ops.push({
        type: 'set',
        ref: doc(db, COLLECTIONS.SETTINGS, 'letterhead'),
        data: DEFAULT_LETTERHEAD,
      });
      ops.push({
        type: 'set',
        ref: doc(db, COLLECTIONS.SETTINGS, 'system'),
        data: {
          initialized: true,
          seededAt: new Date().toISOString(),
          school: 'SMA IT AL ITTIHAD',
        },
      });

      await commitBatchedWrites(ops);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, COLLECTIONS.SETTINGS);
    }
  },
};
