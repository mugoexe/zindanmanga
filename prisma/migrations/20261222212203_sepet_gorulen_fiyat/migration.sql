-- Sepet bu blokta kullanılmaya başlıyor; tablo canlıda boş.
ALTER TABLE "CartItem" ADD COLUMN "seenPriceKurus" INTEGER NOT NULL;

ALTER TABLE "CartItem"
  ADD CONSTRAINT "CartItem_seen_price_positive" CHECK ("seenPriceKurus" > 0);
