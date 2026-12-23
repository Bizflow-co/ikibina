-- DropIndex
DROP INDEX "transaction_loanRequestId_key";

-- AlterTable
ALTER TABLE "loan_request" ADD COLUMN     "boardNote" TEXT,
ADD COLUMN     "chairmanApprovedAt" TIMESTAMP(3),
ADD COLUMN     "chairmanApprovedById" TEXT,
ADD COLUMN     "requestedById" TEXT,
ADD COLUMN     "treasurerApprovedAt" TIMESTAMP(3),
ADD COLUMN     "treasurerApprovedById" TEXT;

-- CreateIndex
CREATE INDEX "transaction_loanRequestId_idx" ON "transaction"("loanRequestId");

-- AddForeignKey
ALTER TABLE "loan_request" ADD CONSTRAINT "loan_request_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "loan_request" ADD CONSTRAINT "loan_request_chairmanApprovedById_fkey" FOREIGN KEY ("chairmanApprovedById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "loan_request" ADD CONSTRAINT "loan_request_treasurerApprovedById_fkey" FOREIGN KEY ("treasurerApprovedById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
