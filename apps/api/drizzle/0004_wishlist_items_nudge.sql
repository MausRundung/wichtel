ALTER TABLE `participants` ADD `wishlist_items` json;--> statement-breakpoint
UPDATE `participants` SET `wishlist_items` = CASE WHEN `wishlist_text` IS NULL OR TRIM(`wishlist_text`) = '' THEN JSON_ARRAY() ELSE JSON_ARRAY(LEFT(TRIM(`wishlist_text`), 200)) END;--> statement-breakpoint
ALTER TABLE `participants` DROP COLUMN `wishlist_text`, DROP COLUMN `wishlist_links`;--> statement-breakpoint
ALTER TABLE `assignments` ADD `nudged_at` datetime(3);
