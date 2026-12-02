CREATE TABLE `exclusions` (
	`id` char(26) NOT NULL,
	`group_id` char(26) NOT NULL,
	`participant_giver_id` char(26) NOT NULL,
	`participant_receiver_id` char(26) NOT NULL,
	`created_by_participant_id` char(26),
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `exclusions_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_exclusion_pair` UNIQUE(`group_id`,`participant_giver_id`,`participant_receiver_id`)
);
--> statement-breakpoint
ALTER TABLE `exclusions` ADD CONSTRAINT `exclusions_group_id_groups_id_fk` FOREIGN KEY (`group_id`) REFERENCES `groups`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `idx_exclusions_group` ON `exclusions` (`group_id`);