-- AlterTable
ALTER TABLE `Ticket` ADD COLUMN `closedAt` DATETIME(3) NULL;


-- Tickets that were already CLOSED have no close time yet:
-- use their last update time as the best guess.
UPDATE `Ticket` SET `closedAt` = `updatedAt` WHERE `status` = 'CLOSED';
