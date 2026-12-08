-- AlterTable
ALTER TABLE `ticket` ADD COLUMN `ticketNumber` VARCHAR(20) NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX `Ticket_ticketNumber_key` ON `Ticket`(`ticketNumber`);

