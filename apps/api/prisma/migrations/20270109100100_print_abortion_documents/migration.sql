-- Ba mẫu giấy của hồ sơ phá thai ở Quản lý mẫu in (docs/DECISIONS.md #367).
-- ALTER TYPE ... ADD VALUE không dùng được giá trị mới trong cùng transaction — migration này chưa có dòng nào dùng giá trị mới.
ALTER TYPE "PrintDocumentType" ADD VALUE 'ABORTION_CONSENT';
ALTER TYPE "PrintDocumentType" ADD VALUE 'ABORTION_GUARDIAN_CONSENT';
ALTER TYPE "PrintDocumentType" ADD VALUE 'ABORTION_HOME_GUIDE';
