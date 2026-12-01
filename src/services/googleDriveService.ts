export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  size?: string;
  webViewLink?: string;
  parents?: string[];
}

export interface DriveAboutInfo {
  user?: {
    displayName?: string;
    emailAddress?: string;
    photoLink?: string;
  };
  storageQuota?: {
    limit?: string;
    usage?: string;
  };
}

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';
const DEFAULT_SCHOOL_FOLDER = 'Arsip Presensi SMA IT AL ITTIHAD';

async function handleDriveResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let message = `Google Drive API Error (${res.status})`;
    try {
      const errBody = await res.json();
      if (errBody?.error?.message) {
        message = errBody.error.message;
      }
    } catch {
      // ignore JSON parse failure
    }
    throw new Error(message);
  }
  if (res.status === 204) {
    return {} as T;
  }
  return res.json() as Promise<T>;
}

export const GoogleDriveService = {
  /**
   * Fetch connected Google account and storage quota
   */
  async getAboutInfo(accessToken: string): Promise<DriveAboutInfo> {
    const res = await fetch(`${DRIVE_API_BASE}/about?fields=user,storageQuota`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    return handleDriveResponse<DriveAboutInfo>(res);
  },

  /**
   * Find or create the dedicated school archive folder in Google Drive
   */
  async ensureSchoolFolder(
    accessToken: string,
    folderName: string = DEFAULT_SCHOOL_FOLDER
  ): Promise<DriveFileItem> {
    const escapedName = folderName.replace(/'/g, "\\'");
    const q = encodeURIComponent(
      `name = '${escapedName}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`
    );
    const listRes = await fetch(
      `${DRIVE_API_BASE}/files?q=${q}&fields=files(id,name,mimeType,modifiedTime,webViewLink)&pageSize=5`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
    const listData = await handleDriveResponse<{ files: DriveFileItem[] }>(listRes);
    if (listData.files && listData.files.length > 0) {
      return listData.files[0];
    }

    const createRes = await fetch(
      `${DRIVE_API_BASE}/files?fields=id,name,mimeType,modifiedTime,webViewLink`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: folderName,
          mimeType: 'application/vnd.google-apps.folder',
        }),
      }
    );
    return handleDriveResponse<DriveFileItem>(createRes);
  },

  /**
   * List files in a folder or across Google Drive
   */
  async listFiles(
    accessToken: string,
    options?: {
      folderId?: string;
      searchQuery?: string;
      pageSize?: number;
    }
  ): Promise<DriveFileItem[]> {
    const conditions: string[] = ['trashed = false'];

    if (options?.folderId && options.folderId !== 'all') {
      const safeFolder = options.folderId.replace(/'/g, "\\'");
      conditions.push(`'${safeFolder}' in parents`);
    }

    if (options?.searchQuery?.trim()) {
      const safeSearch = options.searchQuery.trim().replace(/'/g, "\\'");
      conditions.push(`name contains '${safeSearch}'`);
    }

    const q = encodeURIComponent(conditions.join(' and '));
    const pageSize = options?.pageSize || 50;
    const fields = encodeURIComponent(
      'files(id,name,mimeType,modifiedTime,size,webViewLink,parents)'
    );

    const res = await fetch(
      `${DRIVE_API_BASE}/files?q=${q}&orderBy=folder,modifiedTime desc&pageSize=${pageSize}&fields=${fields}`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
    const data = await handleDriveResponse<{ files: DriveFileItem[] }>(res);
    return data.files || [];
  },

  /**
   * Upload a Blob (PDF, Excel, JSON, Image, etc.) to Google Drive using multipart/related
   */
  async uploadFile(
    accessToken: string,
    params: {
      fileName: string;
      mimeType: string;
      blob: Blob;
      parentFolderId?: string;
    }
  ): Promise<DriveFileItem> {
    const metadata: Record<string, unknown> = {
      name: params.fileName,
      mimeType: params.mimeType,
    };
    if (params.parentFolderId) {
      metadata.parents = [params.parentFolderId];
    }

    const boundary = `smait_drive_boundary_${Date.now()}`;
    const metadataPart = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(
      metadata
    )}\r\n`;
    const fileHeaderPart = `--${boundary}\r\nContent-Type: ${params.mimeType}\r\n\r\n`;
    const closingPart = `\r\n--${boundary}--`;

    const multipartBody = new Blob([
      metadataPart,
      fileHeaderPart,
      params.blob,
      closingPart,
    ]);

    const res = await fetch(
      `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id,name,mimeType,modifiedTime,size,webViewLink,parents`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': `multipart/related; boundary=${boundary}`,
        },
        body: multipartBody,
      }
    );

    return handleDriveResponse<DriveFileItem>(res);
  },

  /**
   * Rename a file in Google Drive
   */
  async renameFile(
    accessToken: string,
    fileId: string,
    newName: string
  ): Promise<DriveFileItem> {
    const res = await fetch(
      `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?fields=id,name,mimeType,modifiedTime,size,webViewLink`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ name: newName }),
      }
    );
    return handleDriveResponse<DriveFileItem>(res);
  },

  /**
   * Delete a file from Google Drive (must only be called after user confirmation)
   */
  async deleteFile(accessToken: string, fileId: string): Promise<void> {
    const res = await fetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    await handleDriveResponse(res);
  },

  /**
   * Download file content from Google Drive
   */
  async downloadFile(accessToken: string, fileId: string, fileName: string): Promise<void> {
    const res = await fetch(
      `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      }
    );
    if (!res.ok) {
      throw new Error(`Gagal mengunduh file dari Google Drive (${res.status})`);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },
};
