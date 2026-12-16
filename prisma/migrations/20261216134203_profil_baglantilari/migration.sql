-- Bağlantılar düz bir liste olur. Eski alan hiçbir ekrandan yazılamıyordu.
ALTER TABLE "Profile" DROP COLUMN "socialLinks",
ADD COLUMN "links" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
