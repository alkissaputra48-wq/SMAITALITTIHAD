/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import {
  Student,
  AttendanceRecord,
  AttendanceCategory,
  User,
  ApiSyncConfig,
  SyncLog,
  NotificationLog,
  AttendanceStatus,
  LetterheadConfig,
  SharedUploadBatch,
  StudentOrganization,
  SharedAnnouncement,
} from './types';
import { StorageService } from './services/storage';
import { ApiSyncService } from './services/apiSyncService';
import { FirestoreService } from './services/firestoreService';
import { sanitizeDocId } from './services/crypto';
import { getLocalDateStr } from './utils/dateUtils';
import { getUserAllowedMenus } from './utils/permissions';
import {
  testFirestoreConnection,
  initDriveAuth,
  googleSignInForDrive,
  googleSignInForAdmin,
  logoutDriveAuth,
} from './lib/firebase';
import type { User as FirebaseUser } from 'firebase/auth';

import { Navbar } from './components/Navbar';
import { Sidebar } from './components/Sidebar';
import { DashboardView } from './components/Dashboard/DashboardView';
import { QrScannerView } from './components/Scanner/QrScannerView';
import { AttendanceTable } from './components/Attendance/AttendanceTable';
import { ManualAttendanceModal } from './components/Attendance/ManualAttendanceModal';
import { MonthlyRecapMatrix } from './components/Recap/MonthlyRecapMatrix';
import { GoogleDriveView } from './components/Drive/GoogleDriveView';
import { StudentList } from './components/Students/StudentList';
import { CategoryManager } from './components/Categories/CategoryManager';
import { ParentNotificationCenter } from './components/Notifications/ParentNotificationCenter';
import { ApiConfigView } from './components/Sync/ApiConfigView';
import { UserManagement } from './components/Auth/UserManagement';
import { LoginModal } from './components/Auth/LoginModal';
import { DatabaseManagerView } from './components/Database/DatabaseManagerView';
import { AbsentInputView } from './components/Attendance/AbsentInputView';
import { OrganizationAttendanceView } from './components/Organization/OrganizationAttendanceView';
import { WalasView } from './components/Walas/WalasView';
import { AnnouncementsView } from './components/Announcements/AnnouncementsView';

const DEFAULT_ORGANIZATIONS: StudentOrganization[] = [
  {
    id: 'org-osis',
    name: 'OSIS',
    description: 'Organisasi Siswa Intra Sekolah SMA IT AL ITTIHAD',
    memberStudentIds: [],
    createdAt: getLocalDateStr(),
  },
];

export default function App() {
  // Mandatory Admin-Only Session State (held in memory only; requires admin login on entry)
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [users, setUsers] = useState<User[]>(() => StorageService.getUsers());
  const [students, setStudents] = useState<Student[]>(() => StorageService.getStudents());
  const [categories, setCategories] = useState<AttendanceCategory[]>(() => StorageService.getCategories());
  const [attendanceRecords, setAttendanceRecords] = useState<AttendanceRecord[]>(() => StorageService.getAttendance());
  const [uploads, setUploads] = useState<SharedUploadBatch[]>([]);
  const [announcements, setAnnouncements] = useState<SharedAnnouncement[]>([]);
  const [organizations, setOrganizations] = useState<StudentOrganization[]>(DEFAULT_ORGANIZATIONS);
  const [apiConfig, setApiConfig] = useState<ApiSyncConfig>(() => StorageService.getApiConfig());
  const [syncLogs, setSyncLogs] = useState<SyncLog[]>(() => StorageService.getSyncLogs());
  const [notifications, setNotifications] = useState<NotificationLog[]>(() => StorageService.getNotifications());
  const [letterhead, setLetterhead] = useState<LetterheadConfig>(() => StorageService.getLetterhead());

  // Sync & UI States
  const [isDbSyncing, setIsDbSyncing] = useState<boolean>(true);
  const [currentTab, setCurrentTab] = useState<string>('dashboard');
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState<boolean>(false);
  const [isDesktopSidebarOpen, setIsDesktopSidebarOpen] = useState<boolean>(true);
  const [isManualModalOpen, setIsManualModalOpen] = useState<boolean>(false);
  const [selectedClassFilter, setSelectedClassFilter] = useState<string>('all');
  const [absentClassFilter, setAbsentClassFilter] = useState<string>('all');

  // Google Drive OAuth States (in-memory access token only)
  const [driveUser, setDriveUser] = useState<FirebaseUser | null>(null);
  const [driveAccessToken, setDriveAccessToken] = useState<string | null>(null);
  const [isDriveLoggingIn, setIsDriveLoggingIn] = useState<boolean>(false);

  const todayStr = getLocalDateStr();
  const sessionIdRef = useRef(`sess-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`);

  // Real-time online presence heartbeat for logged-in user
  useEffect(() => {
    const activeUserId = currentUser?.id;
    if (!activeUserId) return;

    const sendHeartbeat = (isOnline: boolean) => {
      FirestoreService.updateUserPresence(activeUserId, {
        isOnline,
        lastSeenAt: new Date().toISOString(),
        activeSessionId: sessionIdRef.current,
      }).catch(console.warn);
    };

    sendHeartbeat(true);
    const interval = setInterval(() => sendHeartbeat(true), 45_000);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        sendHeartbeat(true);
      }
    };
    const handleUnload = () => {
      sendHeartbeat(false);
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', handleUnload);
    window.addEventListener('beforeunload', handleUnload);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', handleUnload);
      window.removeEventListener('beforeunload', handleUnload);
    };
  }, [currentUser?.id]);

  // Attempt fullscreen on opening / first user interaction when supported by browser
  useEffect(() => {
    const requestFs = () => {
      try {
        if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
          document.documentElement.requestFullscreen().catch(() => {});
        }
      } catch {
        // Ignore browser/iframe fullscreen restrictions
      }
    };
    requestFs();
    window.addEventListener('pointerdown', requestFs, { once: true });
    return () => {
      window.removeEventListener('pointerdown', requestFs);
    };
  }, []);

  // Google Drive Auth state listener
  useEffect(() => {
    const unsubDriveAuth = initDriveAuth(
      (user, token) => {
        setDriveUser(user);
        setDriveAccessToken(token);
      },
      () => {
        setDriveUser(null);
        setDriveAccessToken(null);
      }
    );
    return () => unsubDriveAuth();
  }, []);

  const handleDriveSignIn = useCallback(async () => {
    setIsDriveLoggingIn(true);
    try {
      const result = await googleSignInForDrive();
      if (result) {
        setDriveUser(result.user);
        setDriveAccessToken(result.accessToken);
      }
    } catch (err) {
      console.error('Google Drive login failed:', err);
    } finally {
      setIsDriveLoggingIn(false);
    }
  }, []);

  const handleGoogleAdminLogin = useCallback(async () => {
    setIsDriveLoggingIn(true);
    try {
      const result = await googleSignInForAdmin();
      if (result && result.email) {
        if (result.accessToken) {
          setDriveUser(result.user);
          setDriveAccessToken(result.accessToken);
        }
        return {
          email: result.email,
          accessToken: result.accessToken || '',
        };
      }
      return null;
    } finally {
      setIsDriveLoggingIn(false);
    }
  }, []);

  const handleDriveSignOut = useCallback(async () => {
    await logoutDriveAuth();
    setDriveUser(null);
    setDriveAccessToken(null);
  }, []);

  // Real-time Firestore sync (single shared source of truth across all Admin sessions)
  useEffect(() => {
    let active = true;
    testFirestoreConnection().catch(console.warn);
    FirestoreService.initializeDatabaseIfEmpty()
      .catch(console.warn)
      .finally(() => {
        if (active) setIsDbSyncing(false);
      });

    const unsubUsers = FirestoreService.subscribeUsers((remoteUsers) => {
      if (remoteUsers && remoteUsers.length > 0) {
        setUsers(remoteUsers);
        // Keep currentUser metadata in sync if updated by another admin
        setCurrentUser((prev) => {
          if (!prev) return null;
          const updated = remoteUsers.find((u) => u.id === prev.id);
          if (!updated) return null;
          if (
            updated.role !== 'super_admin' &&
            (updated.isAdmin !== true ||
              updated.approvalStatus === 'pending' ||
              updated.approvalStatus === 'rejected')
          ) {
            return null;
          }
          return updated;
        });
      }
    });

    const unsubStudents = FirestoreService.subscribeStudents((remoteStudents) => {
      setStudents(remoteStudents);
    });

    const unsubAttendance = FirestoreService.subscribeAttendance((remoteAttendance) => {
      setAttendanceRecords(remoteAttendance);
    });

    const unsubCategories = FirestoreService.subscribeCategories((remoteCategories) => {
      setCategories(remoteCategories);
    });

    const unsubUploads = FirestoreService.subscribeUploads((remoteUploads) => {
      setUploads(remoteUploads);
    });

    const unsubOrganizations = FirestoreService.subscribeOrganizations((remoteOrgs) => {
      if (remoteOrgs && remoteOrgs.length > 0) {
        setOrganizations(remoteOrgs);
      }
    });

    const unsubAnnouncements = FirestoreService.subscribeAnnouncements((remoteAnnouncements) => {
      setAnnouncements(remoteAnnouncements);
    });

    const unsubLetterhead = FirestoreService.subscribeLetterhead((remoteLetterhead) => {
      if (remoteLetterhead && remoteLetterhead.schoolName) {
        setLetterhead(remoteLetterhead);
      }
    });

    return () => {
      active = false;
      unsubUsers();
      unsubStudents();
      unsubAttendance();
      unsubCategories();
      unsubUploads();
      unsubOrganizations();
      unsubAnnouncements();
      unsubLetterhead();
    };
  }, []);

  // Save offline mirrors to localStorage
  useEffect(() => {
    StorageService.saveUsers(users);
  }, [users]);

  useEffect(() => {
    StorageService.saveStudents(students);
  }, [students]);

  useEffect(() => {
    StorageService.saveCategories(categories);
  }, [categories]);

  useEffect(() => {
    const timer = setTimeout(() => {
      StorageService.saveAttendance(attendanceRecords);
    }, 600);
    return () => clearTimeout(timer);
  }, [attendanceRecords]);

  useEffect(() => {
    StorageService.saveApiConfig(apiConfig);
  }, [apiConfig]);

  useEffect(() => {
    StorageService.saveSyncLogs(syncLogs);
  }, [syncLogs]);

  useEffect(() => {
    StorageService.saveNotifications(notifications);
  }, [notifications]);

  useEffect(() => {
    StorageService.saveLetterhead(letterhead);
  }, [letterhead]);

  // Periodic Auto-Sync simulation if enabled (Super Admin only)
  useEffect(() => {
    if (!currentUser || currentUser.role !== 'super_admin' || !apiConfig.autoSyncEnabled) return;

    const intervalMinutes = apiConfig.syncIntervalMinutes || 30;
    const intervalMs = intervalMinutes * 60 * 1000;

    const timer = setInterval(async () => {
      try {
        const result = await ApiSyncService.performSync(apiConfig, students, attendanceRecords);
        setApiConfig(result.updatedConfig);
        setSyncLogs(StorageService.getSyncLogs());
      } catch (err) {
        console.warn('Auto sync failed:', err);
      }
    }, intervalMs);

    return () => clearInterval(timer);
  }, [currentUser, apiConfig, students, attendanceRecords]);

  const totalAlpaToday = attendanceRecords.filter(
    (r) => r.date === todayStr && r.status === 'alpa' && !r.notifiedParent
  ).length;

  // Attendance Handlers (deterministic 1 record per student + category + date)
  const handleAddAttendance = useCallback((recordData: Omit<AttendanceRecord, 'id'>) => {
    const deterministicId = sanitizeDocId(
      `${recordData.studentId}_${recordData.categoryId}_${recordData.date}`,
      'att'
    );
    const newRecord: AttendanceRecord = {
      ...recordData,
      id: deterministicId,
    };
    setAttendanceRecords((prev) => {
      const filtered = prev.filter(
        (r) =>
          r.id !== deterministicId &&
          !(
            r.studentId === newRecord.studentId &&
            r.categoryId === newRecord.categoryId &&
            r.date === newRecord.date
          )
      );
      return [newRecord, ...filtered];
    });
    FirestoreService.saveAttendanceRecord(newRecord).catch(console.warn);
  }, []);

  const handleBatchAddAttendance = useCallback(async (recordsData: Omit<AttendanceRecord, 'id'>[]) => {
    if (recordsData.length === 0) return;
    const newRecords: AttendanceRecord[] = recordsData.map((rec) => ({
      ...rec,
      id: sanitizeDocId(`${rec.studentId}_${rec.categoryId}_${rec.date}`, 'att'),
    }));
    const newIdSet = new Set(newRecords.map((r) => r.id));
    setAttendanceRecords((prev) => {
      const remaining = prev.filter((r) => !newIdSet.has(r.id));
      return [...newRecords, ...remaining];
    });
    await FirestoreService.batchSaveAttendanceRecords(newRecords).catch(console.warn);
  }, []);

  const handleQuickMarkAbsent = useCallback(
    (student: Student, status: 'izin' | 'sakit' | 'alpa', categoryId?: string) => {
      const cat =
        categories.find((c) => c.id === categoryId) ||
        categories.find((c) => c.code === 'PAGI') ||
        categories[0];
      if (!cat) return;
      const now = new Date();
      const timeStr = now.toLocaleTimeString('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
      handleAddAttendance({
        studentId: student.id,
        studentNis: student.nis,
        studentName: student.name,
        classId: student.classId,
        categoryId: cat.id,
        categoryName: cat.name,
        date: getLocalDateStr(now),
        time: timeStr,
        status,
        notes:
          status === 'sakit'
            ? 'Sakit (dicatat dari monitoring)'
            : status === 'izin'
            ? 'Izin (dicatat dari monitoring)'
            : 'Alpa (dicatat dari monitoring)',
        method: 'manual',
        verifiedBy: currentUser?.name || 'Admin',
        notifiedParent: false,
      });
    },
    [categories, currentUser?.name, handleAddAttendance]
  );

  const handleBulkImportAttendance = useCallback(
    async (imported: Omit<AttendanceRecord, 'id'>[], fileName = 'upload_presensi.xlsx') => {
      if (!currentUser || imported.length === 0) return;
      const batchId = sanitizeDocId(`${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, 'upl-att');
      const newRecords: AttendanceRecord[] = imported.map((rec, idx) => ({
        ...rec,
        id: sanitizeDocId(`${rec.studentNis}-${rec.date}-${idx}-${Date.now()}`, 'att'),
        uploadBatchId: batchId,
      }));

      setAttendanceRecords((prev) => [...newRecords, ...prev]);
      await FirestoreService.batchSaveAttendanceRecords(newRecords).catch(console.warn);

      const batchLog: SharedUploadBatch = {
        id: batchId,
        title: `Upload Presensi Excel (${newRecords.length} data)`,
        fileName,
        dataType: 'attendance',
        recordCount: newRecords.length,
        targetIds: newRecords.map((r) => r.id).slice(0, 950),
        uploadedBy: currentUser.username,
        uploadedByName: currentUser.name,
        uploadedAt: new Date().toISOString(),
        notes: `Import massal ${newRecords.length} catatan kehadiran ke database bersama.`,
      };
      await FirestoreService.saveUploadBatch(batchLog).catch(console.warn);
    },
    [currentUser]
  );

  const handleUpdateStatus = useCallback((recordId: string, newStatus: AttendanceStatus, notes?: string) => {
    setAttendanceRecords((prev) =>
      prev.map((r) => {
        if (r.id === recordId) {
          const updated: AttendanceRecord = {
            ...r,
            status: newStatus,
            notes: notes !== undefined ? notes : r.notes,
            notifiedParent: newStatus !== 'hadir' ? r.notifiedParent : false,
          };
          FirestoreService.saveAttendanceRecord(updated).catch(console.warn);
          return updated;
        }
        return r;
      })
    );
  }, []);

  const handleDeleteRecord = useCallback((recordId: string) => {
    setAttendanceRecords((prev) => prev.filter((r) => r.id !== recordId));
    FirestoreService.deleteAttendanceRecord(recordId).catch(console.warn);
  }, []);

  const handleDeleteRecordsBulk = useCallback(async (recordIds: string[]) => {
    const idSet = new Set(recordIds);
    setAttendanceRecords((prev) => prev.filter((r) => !idSet.has(r.id)));
    await FirestoreService.deleteAttendanceByIds(recordIds).catch(console.warn);
  }, []);

  const handleClearAllAttendance = useCallback(async () => {
    setAttendanceRecords([]);
    StorageService.saveAttendance([]);
    await FirestoreService.clearAttendanceData().catch(console.warn);
  }, []);

  // Student Handlers
  const handleAddStudent = useCallback((data: Omit<Student, 'id' | 'qrCodeData' | 'createdDate'>) => {
    const newStudent: Student = {
      ...data,
      id: sanitizeDocId(`${data.nis}-${Date.now()}`, 'std'),
      qrCodeData: `SMAIT-${data.nis}-${data.nisn}`,
      createdDate: new Date().toISOString().split('T')[0],
    };

    setStudents((prev) => [newStudent, ...prev]);
    FirestoreService.saveStudent(newStudent).catch(console.warn);
  }, []);

  const handleUpdateStudent = useCallback((id: string, data: Partial<Student>) => {
    setStudents((prev) =>
      prev.map((s) => {
        if (s.id === id) {
          const updated: Student = { ...s, ...data };
          if (data.nis || data.nisn) {
            updated.qrCodeData = `SMAIT-${updated.nis}-${updated.nisn}`;
          }
          FirestoreService.saveStudent(updated).catch(console.warn);
          return updated;
        }
        return s;
      })
    );
  }, []);

  const handleDeleteStudent = useCallback((id: string) => {
    setStudents((prev) => prev.filter((s) => s.id !== id));
    setAttendanceRecords((prev) => prev.filter((r) => r.studentId !== id));
    FirestoreService.deleteStudent(id).catch(console.warn);
  }, []);

  const handleDeleteStudentsBulk = useCallback(async (ids: string[]) => {
    const idSet = new Set(ids);
    setStudents((prev) => prev.filter((s) => !idSet.has(s.id)));
    setAttendanceRecords((prev) => prev.filter((r) => !idSet.has(r.studentId)));
    await FirestoreService.deleteStudentsByIds(ids).catch(console.warn);
  }, []);

  const handleDeleteStudentsByClass = useCallback(
    async (classId: string) => {
      const targetIds = students.filter((s) => s.classId === classId).map((s) => s.id);
      if (targetIds.length === 0) return;
      await handleDeleteStudentsBulk(targetIds);
    },
    [students, handleDeleteStudentsBulk]
  );

  const handleClearAllStudents = useCallback(async () => {
    setStudents([]);
    setAttendanceRecords([]);
    await FirestoreService.clearStudentsData().catch(console.warn);
  }, []);

  const handleBulkImportStudents = useCallback(
    async (
      imported: Omit<Student, 'id' | 'qrCodeData' | 'createdDate'>[],
      fileName = 'upload_siswa.xlsx'
    ) => {
      if (!currentUser || imported.length === 0) return;
      const today = new Date().toISOString().split('T')[0];
      const batchId = sanitizeDocId(`${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, 'upl-std');

      // Upsert by matching existing NIS if present, otherwise deterministic sanitized ID
      const existingByNis = new Map(students.map((s) => [s.nis.trim(), s]));
      const upserted: Student[] = imported.map((data) => {
        const existing = existingByNis.get(data.nis.trim());
        const id = existing ? existing.id : sanitizeDocId(data.nis, 'std');
        return {
          ...data,
          id,
          qrCodeData: `SMAIT-${data.nis}-${data.nisn}`,
          createdDate: existing?.createdDate || today,
          uploadBatchId: batchId,
        };
      });

      const upsertMap = new Map(upserted.map((s) => [s.id, s]));
      setStudents((prev) => {
        const remaining = prev.filter((s) => !upsertMap.has(s.id));
        return [...upserted, ...remaining];
      });

      await FirestoreService.batchSaveStudents(upserted).catch(console.warn);

      const batchLog: SharedUploadBatch = {
        id: batchId,
        title: `Upload Master Siswa (${upserted.length} santri)`,
        fileName,
        dataType: 'students',
        recordCount: upserted.length,
        targetIds: upserted.map((s) => s.id).slice(0, 950),
        uploadedBy: currentUser.username,
        uploadedByName: currentUser.name,
        uploadedAt: new Date().toISOString(),
        notes: `Sinkronisasi massal ${upserted.length} data siswa ke database bersama.`,
      };
      await FirestoreService.saveUploadBatch(batchLog).catch(console.warn);
    },
    [currentUser, students]
  );

  // Shared Note / Upload Log Handlers
  const handleCreateSharedNote = useCallback(
    async (title: string, notes: string) => {
      if (!currentUser) return;
      const noteBatch: SharedUploadBatch = {
        id: sanitizeDocId(`${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, 'upl-doc'),
        title,
        fileName: 'catatan-admin-bersama',
        dataType: 'document',
        recordCount: 1,
        targetIds: [],
        uploadedBy: currentUser.username,
        uploadedByName: currentUser.name,
        uploadedAt: new Date().toISOString(),
        notes,
      };
      await FirestoreService.saveUploadBatch(noteBatch).catch(console.warn);
    },
    [currentUser]
  );

  const handleDeleteUploadBatch = useCallback(
    async (batch: SharedUploadBatch, removeLinkedRecords: boolean) => {
      await FirestoreService.deleteUploadBatch(batch, removeLinkedRecords).catch(console.warn);
    },
    []
  );

  // Student Organization Handlers (OSIS, etc.)
  const handleSaveOrganization = useCallback(async (org: StudentOrganization) => {
    setOrganizations((prev) => {
      const exists = prev.some((o) => o.id === org.id);
      if (exists) {
        return prev.map((o) => (o.id === org.id ? org : o));
      }
      return [...prev, org];
    });
    await FirestoreService.saveOrganization(org).catch(console.warn);
  }, []);

  const handleDeleteOrganization = useCallback(async (orgId: string) => {
    setOrganizations((prev) => prev.filter((o) => o.id !== orgId));
    await FirestoreService.deleteOrganization(orgId).catch(console.warn);
  }, []);

  // Shared Announcement / Note Handlers
  const handleSaveAnnouncement = useCallback(async (item: SharedAnnouncement) => {
    setAnnouncements((prev) => {
      const exists = prev.some((a) => a.id === item.id);
      const next = exists ? prev.map((a) => (a.id === item.id ? item : a)) : [item, ...prev];
      return [...next].sort((a, b) => {
        if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
        return (b.createdAt || '').localeCompare(a.createdAt || '');
      });
    });
    await FirestoreService.saveAnnouncement(item).catch(console.warn);
  }, []);

  const handleDeleteAnnouncement = useCallback(async (annId: string) => {
    setAnnouncements((prev) => prev.filter((a) => a.id !== annId));
    await FirestoreService.deleteAnnouncement(annId).catch(console.warn);
  }, []);

  // Category Handlers
  const handleAddCategory = useCallback((cat: Omit<AttendanceCategory, 'id'>) => {
    const newCat: AttendanceCategory = {
      ...cat,
      id: sanitizeDocId(`${cat.code}-${Date.now()}`, 'cat'),
    };
    setCategories((prev) => [...prev, newCat]);
    FirestoreService.saveCategory(newCat).catch(console.warn);
  }, []);

  const handleUpdateCategory = useCallback((id: string, data: Partial<AttendanceCategory>) => {
    setCategories((prev) =>
      prev.map((c) => {
        if (c.id === id) {
          const updated = { ...c, ...data };
          FirestoreService.saveCategory(updated).catch(console.warn);
          return updated;
        }
        return c;
      })
    );
  }, []);

  const handleDeleteCategory = useCallback((id: string) => {
    setCategories((prev) => prev.filter((c) => c.id !== id));
    FirestoreService.deleteCategory(id).catch(console.warn);
  }, []);

  // Letterhead Handler
  const handleUpdateLetterhead = useCallback((newConfig: LetterheadConfig) => {
    setLetterhead(newConfig);
    FirestoreService.saveLetterhead(newConfig).catch(console.warn);
  }, []);

  // WhatsApp Handlers
  const handleSendSingleWhatsApp = useCallback((record: AttendanceRecord) => {
    const updated: AttendanceRecord = {
      ...record,
      notifiedParent: true,
      parentNotifiedAt: new Date().toLocaleString('id-ID'),
    };
    setAttendanceRecords((prev) => prev.map((r) => (r.id === record.id ? updated : r)));
    FirestoreService.saveAttendanceRecord(updated).catch(console.warn);
  }, []);

  const handleSendBatchWhatsApp = useCallback((records: AttendanceRecord[]) => {
    const ids = new Set(records.map((r) => r.id));
    const nowStr = new Date().toLocaleString('id-ID');

    setAttendanceRecords((prev) =>
      prev.map((r) => {
        if (ids.has(r.id)) {
          const updated: AttendanceRecord = { ...r, notifiedParent: true, parentNotifiedAt: nowStr };
          FirestoreService.saveAttendanceRecord(updated).catch(console.warn);
          return updated;
        }
        return r;
      })
    );

    alert(`Berhasil menandai ${records.length} pesan pemberitahuan WhatsApp ke wali siswa.`);
  }, []);

  // Admin Account Management (Synced to Firestore)
  const handleAddUser = useCallback(async (newUser: User) => {
    setUsers((prev) => [...prev, newUser]);
    await FirestoreService.saveUser(newUser).catch(console.warn);
  }, []);

  const handleUpdateUser = useCallback(async (id: string, data: Partial<User>) => {
    let updatedObj: User | undefined;
    setUsers((prev) =>
      prev.map((u) => {
        if (u.id === id) {
          updatedObj = { ...u, ...data };
          return updatedObj;
        }
        return u;
      })
    );
    if (updatedObj) {
      await FirestoreService.saveUser(updatedObj).catch(console.warn);
    }
  }, []);

  const handleDeleteUser = useCallback(async (id: string) => {
    setUsers((prev) => prev.filter((u) => u.id !== id));
    await FirestoreService.deleteUser(id).catch(console.warn);
  }, []);

  const handleResetSystemData = useCallback(async () => {
    await FirestoreService.resetDatabaseToFactory().catch(console.warn);
    const seeded = StorageService.resetToDefault();
    setCategories(seeded.categories);
    setStudents(seeded.students);
    setAttendanceRecords([]);
    setLetterhead(seeded.letterhead);
    alert('Database Cloud berhasil dipulihkan ke data awal SMA IT AL ITTIHAD (29 santri XII 1, presensi bersih).');
  }, []);

  const handleLogout = useCallback(() => {
    if (currentUser?.id) {
      const nowIso = new Date().toISOString();
      setUsers((prev) =>
        prev.map((u) =>
          u.id === currentUser.id ? { ...u, isOnline: false, lastSeenAt: nowIso } : u
        )
      );
      FirestoreService.updateUserPresence(currentUser.id, {
        isOnline: false,
        lastSeenAt: nowIso,
      }).catch(console.warn);
    }
    setCurrentUser(null);
    setCurrentTab('dashboard');
  }, [currentUser?.id]);

  const isSuperAdmin = currentUser?.role === 'super_admin';
  const allowedMenus = getUserAllowedMenus(currentUser);
  const canAccessTab = (tab: string): boolean => {
    if (isSuperAdmin) return true;
    return allowedMenus.has(tab);
  };
  const fallbackTab =
    currentUser?.role === 'walas' && allowedMenus.has('walas')
      ? 'walas'
      : Array.from(allowedMenus)[0] || 'dashboard';
  const effectiveTab =
    currentUser && !canAccessTab(currentTab) ? fallbackTab : currentTab;

  const availableClasses = Array.from(new Set(students.map((s) => s.classId))).sort();
  const pendingUsersCount = users.filter((u) => u.approvalStatus === 'pending').length;

  // Enforce Admin-Only Authentication Gate before displaying any system data
  if (!currentUser) {
    return (
      <LoginModal
        users={users}
        availableClasses={availableClasses}
        isDbSyncing={isDbSyncing}
        schoolName={letterhead.schoolName}
        yayasanName={letterhead.yayasanName}
        motto={letterhead.motto}
        onRegisterUser={handleAddUser}
        onGoogleAdminLogin={handleGoogleAdminLogin}
        onLoginSuccess={(loggedAdmin, driveToken) => {
          const nowIso = new Date().toISOString();
          const onlineAdmin: User = {
            ...loggedAdmin,
            isOnline: true,
            lastLoginAt: nowIso,
            lastSeenAt: nowIso,
            activeSessionId: sessionIdRef.current,
          };
          setCurrentUser(onlineAdmin);
          setUsers((prev) =>
            prev.some((u) => u.id === onlineAdmin.id)
              ? prev.map((u) => (u.id === onlineAdmin.id ? onlineAdmin : u))
              : [...prev, onlineAdmin]
          );
          if (onlineAdmin.role === 'walas' && getUserAllowedMenus(onlineAdmin).has('walas')) {
            setCurrentTab('walas');
          } else {
            setCurrentTab('dashboard');
          }
          if (driveToken) {
            setDriveAccessToken(driveToken);
          }
          FirestoreService.saveUser(onlineAdmin).catch(console.warn);
        }}
      />
    );
  }

  return (
    <div className="min-h-screen w-full bg-slate-100 flex flex-col font-sans">
      {/* Top Navbar */}
      <Navbar
        currentUser={currentUser}
        apiConfig={apiConfig}
        isDesktopSidebarOpen={isDesktopSidebarOpen}
        onToggleDesktopSidebar={() => setIsDesktopSidebarOpen((prev) => !prev)}
        onToggleSidebarMobile={() => setIsMobileSidebarOpen((prev) => !prev)}
        onOpenScanner={() => setCurrentTab('scanner')}
        onOpenSync={() => setCurrentTab('sync')}
        onLogout={handleLogout}
        canScan={canAccessTab('scanner')}
      />

      <div className="flex flex-1 w-full">
        {/* Left Sidebar */}
        <Sidebar
          currentTab={effectiveTab}
          onTabChange={(tab) => setCurrentTab(tab)}
          currentUser={currentUser}
          isMobileOpen={isMobileSidebarOpen}
          onCloseMobile={() => setIsMobileSidebarOpen(false)}
          isDesktopOpen={isDesktopSidebarOpen}
          onToggleDesktop={() => setIsDesktopSidebarOpen((prev) => !prev)}
          totalAlpaToday={totalAlpaToday}
          pendingUsersCount={pendingUsersCount}
          pinnedAnnouncementsCount={announcements.filter((a) => a.isPinned).length}
          isDriveConnected={Boolean(driveAccessToken)}
        />

        {/* Main Content Area */}
        <main
          className={`flex-1 ${
            isDesktopSidebarOpen ? 'lg:pl-64' : 'lg:pl-0'
          } p-4 md:p-6 lg:p-8 w-full transition-[padding] duration-200`}
        >
          {effectiveTab === 'dashboard' && canAccessTab('dashboard') && (
            <DashboardView
              students={students}
              categories={categories}
              attendanceRecords={attendanceRecords}
              announcements={announcements}
              currentUser={currentUser}
              onNavigate={(tab) => setCurrentTab(tab)}
              onQuickScan={() => setCurrentTab('scanner')}
              onManualAttendance={() => isSuperAdmin && setIsManualModalOpen(true)}
              onOpenAbsentInput={(cls) => {
                if (!canAccessTab('izin_sakit_alpa')) return;
                setAbsentClassFilter(cls || 'all');
                setCurrentTab('izin_sakit_alpa');
              }}
              onQuickMarkAbsent={handleQuickMarkAbsent}
              onSyncApi={() => isSuperAdmin && setCurrentTab('sync')}
              onSendWhatsApp={handleSendSingleWhatsApp}
              onSelectClassFilter={(cls) => {
                setSelectedClassFilter(cls);
                setCurrentTab('presensi');
              }}
            />
          )}

          {effectiveTab === 'walas' && canAccessTab('walas') && (
            <WalasView
              currentUser={currentUser}
              students={students}
              categories={categories}
              attendanceRecords={attendanceRecords}
              onAddAttendance={handleAddAttendance}
              onSendWhatsApp={handleSendSingleWhatsApp}
              onNavigateRekap={
                canAccessTab('rekap') ? () => setCurrentTab('rekap') : undefined
              }
            />
          )}

          {effectiveTab === 'scanner' && canAccessTab('scanner') && (
            <QrScannerView
              students={students}
              categories={categories.filter((c) => c.isActive)}
              attendanceRecords={attendanceRecords}
              onAddAttendance={handleAddAttendance}
              currentUserRole={currentUser.name}
            />
          )}

          {effectiveTab === 'presensi' && canAccessTab('presensi') && (
            <AttendanceTable
              records={attendanceRecords}
              students={students}
              categories={categories}
              currentUserId={currentUser.name}
              userRole={currentUser.role}
              initialClassFilter={selectedClassFilter}
              onAddRecord={handleAddAttendance}
              onBulkImportRecords={isSuperAdmin ? handleBulkImportAttendance : undefined}
              onUpdateStatus={handleUpdateStatus}
              onDeleteRecord={handleDeleteRecord}
              onDeleteRecordsBulk={isSuperAdmin ? handleDeleteRecordsBulk : undefined}
              onSendWhatsApp={handleSendSingleWhatsApp}
              onClearAttendance={isSuperAdmin ? handleClearAllAttendance : undefined}
              onOpenAbsentInput={
                canAccessTab('izin_sakit_alpa')
                  ? () => {
                      setAbsentClassFilter(selectedClassFilter || 'all');
                      setCurrentTab('izin_sakit_alpa');
                    }
                  : undefined
              }
            />
          )}

          {effectiveTab === 'organisasi' && canAccessTab('organisasi') && (
            <OrganizationAttendanceView
              organizations={organizations}
              students={students}
              attendanceRecords={attendanceRecords}
              currentUserName={currentUser.name}
              isSuperAdmin={isSuperAdmin}
              onSaveOrganization={handleSaveOrganization}
              onDeleteOrganization={handleDeleteOrganization}
              onAddAttendance={handleAddAttendance}
              onBatchAddAttendance={handleBatchAddAttendance}
              onDeleteAttendanceRecord={isSuperAdmin ? handleDeleteRecord : undefined}
            />
          )}

          {effectiveTab === 'izin_sakit_alpa' && canAccessTab('izin_sakit_alpa') && (
            <AbsentInputView
              students={students}
              categories={categories}
              attendanceRecords={attendanceRecords}
              currentUserId={currentUser.name}
              initialClassFilter={absentClassFilter}
              onAddRecord={handleAddAttendance}
              onBatchAddRecords={handleBatchAddAttendance}
              onUpdateStatus={handleUpdateStatus}
              onDeleteRecord={handleDeleteRecord}
              onSendWhatsApp={handleSendSingleWhatsApp}
            />
          )}

          {effectiveTab === 'rekap' && canAccessTab('rekap') && (
            <MonthlyRecapMatrix
              students={students}
              records={attendanceRecords}
              categories={categories}
              letterhead={letterhead}
              onUpdateLetterhead={handleUpdateLetterhead}
              driveAccessToken={driveAccessToken}
              onOpenDriveTab={() => canAccessTab('drive') && setCurrentTab('drive')}
              userRole={currentUser.role}
              lockedClassId={currentUser.role === 'walas' ? currentUser.assignedClassId : undefined}
            />
          )}

          {effectiveTab === 'pengumuman' && canAccessTab('pengumuman') && (
            <AnnouncementsView
              announcements={announcements}
              currentUser={currentUser}
              availableClasses={availableClasses}
              onSaveAnnouncement={handleSaveAnnouncement}
              onDeleteAnnouncement={handleDeleteAnnouncement}
            />
          )}

          {effectiveTab === 'database' && canAccessTab('database') && (
            <DatabaseManagerView
              students={students}
              attendanceRecords={attendanceRecords}
              categories={categories}
              users={users}
              uploads={uploads}
              currentUser={currentUser}
              onBulkImportStudents={handleBulkImportStudents}
              onBulkImportAttendance={handleBulkImportAttendance}
              onCreateSharedNote={handleCreateSharedNote}
              onDeleteUploadBatch={handleDeleteUploadBatch}
            />
          )}

          {effectiveTab === 'drive' && canAccessTab('drive') && (
            <GoogleDriveView
              driveUser={driveUser}
              accessToken={driveAccessToken}
              isLoggingIn={isDriveLoggingIn}
              onSignIn={handleDriveSignIn}
              onSignOut={handleDriveSignOut}
              students={students}
              records={attendanceRecords}
              categories={categories}
              letterhead={letterhead}
            />
          )}

          {isSuperAdmin && effectiveTab === 'siswa' && (
            <StudentList
              students={students}
              letterhead={letterhead}
              attendanceRecords={attendanceRecords}
              onAddStudent={handleAddStudent}
              onUpdateStudent={handleUpdateStudent}
              onDeleteStudent={handleDeleteStudent}
              onDeleteStudentsBulk={handleDeleteStudentsBulk}
              onBulkImport={handleBulkImportStudents}
              userRole={currentUser.role}
            />
          )}

          {effectiveTab === 'kategori' && canAccessTab('kategori') && (
            <CategoryManager
              categories={categories}
              onAddCategory={handleAddCategory}
              onUpdateCategory={handleUpdateCategory}
              onDeleteCategory={handleDeleteCategory}
              userRole={currentUser.role}
            />
          )}

          {effectiveTab === 'notifikasi' && canAccessTab('notifikasi') && (
            <ParentNotificationCenter
              students={students}
              records={attendanceRecords}
              categories={categories}
              notifications={notifications}
              onSendBatchNotification={handleSendBatchWhatsApp}
              onSendSingleNotification={handleSendSingleWhatsApp}
            />
          )}

          {isSuperAdmin && effectiveTab === 'sync' && (
            <ApiConfigView
              config={apiConfig}
              logs={syncLogs}
              students={students}
              attendance={attendanceRecords}
              onSaveConfig={(cfg) => setApiConfig(cfg)}
              onSyncComplete={(cfg) => {
                setApiConfig(cfg);
                setSyncLogs(StorageService.getSyncLogs());
              }}
            />
          )}

          {isSuperAdmin && effectiveTab === 'akses' && (
            <UserManagement
              users={users}
              students={students}
              attendanceRecords={attendanceRecords}
              currentUser={currentUser}
              onAddUser={handleAddUser}
              onUpdateUser={handleUpdateUser}
              onDeleteUser={handleDeleteUser}
              onDeleteStudentsByClass={handleDeleteStudentsByClass}
              onClearAllStudents={handleClearAllStudents}
              onResetSystemData={handleResetSystemData}
              onClearAttendance={handleClearAllAttendance}
            />
          )}
        </main>
      </div>

      {/* Manual Attendance Modal (Super Admin only) */}
      {isSuperAdmin && isManualModalOpen && (
        <ManualAttendanceModal
          students={students}
          categories={categories.filter((c) => c.isActive)}
          currentUserId={currentUser.name}
          onSaveRecord={handleAddAttendance}
          onClose={() => setIsManualModalOpen(false)}
        />
      )}
    </div>
  );
}
