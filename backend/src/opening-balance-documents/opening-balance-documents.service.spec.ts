import { OpeningBalanceDocumentsService } from './opening-balance-documents.service';

function createPrismaMock() {
  const tx = {
    openingBalanceDocument: {
      create: jest.fn(),
      update: jest.fn(),
      findUnique: jest.fn(),
    },
    openingBalanceLine: {
      createMany: jest.fn(),
      findMany: jest.fn(),
      deleteMany: jest.fn(),
    },
    approvalAction: {
      create: jest.fn(),
    },
  };

  return {
    ...tx,
    $transaction: jest.fn(async (input: unknown) => {
      if (typeof input === 'function') {
        return input(tx);
      }

      return input;
    }),
  };
}

function createPostingServiceMock() {
  return {
    postOpeningBalance: jest.fn(),
    markEntriesReversed: jest.fn(),
  };
}

describe('OpeningBalanceDocumentsService', () => {
  it('creates opening balance as draft by default', async () => {
    const prisma = createPrismaMock();
    const postingService = createPostingServiceMock();
    const service = new OpeningBalanceDocumentsService(prisma as never, postingService as never);
    const draftHeader = {
      id: 'opening-doc-1',
      documentNo: 'OB-001',
      postingDate: new Date('2026-04-16T00:00:00.000Z'),
      status: 'DRAFT',
      deletedAt: null,
    };
    const lines = [
      {
        id: 'line-1',
        openingBalanceDocumentId: draftHeader.id,
        targetType: 'CASH',
        cashHolderId: 'cash-holder-1',
        signedAmount: '125',
      },
    ];

    prisma.openingBalanceDocument.create.mockResolvedValue(draftHeader);
    prisma.openingBalanceDocument.findUnique.mockResolvedValue(draftHeader);
    prisma.openingBalanceLine.findMany.mockResolvedValue(lines);

    const result = await service.create({
      documentNo: 'OB-001',
      documentDate: '2026-04-16',
      postingDate: '2026-04-16',
      effectiveDate: '2026-04-16',
      lines: [
        {
          targetType: 'CASH' as never,
          cashHolderId: 'cash-holder-1',
          signedAmount: '125',
        },
      ],
    });

    expect(result.header.status).toBe('DRAFT');
    expect(postingService.postOpeningBalance).not.toHaveBeenCalled();
    expect(prisma.approvalAction.create).not.toHaveBeenCalled();
  });

  it('auto-approves opening balance atomically when requested', async () => {
    const prisma = createPrismaMock();
    const postingService = createPostingServiceMock();
    const service = new OpeningBalanceDocumentsService(prisma as never, postingService as never);
    const draftHeader = {
      id: 'opening-doc-2',
      documentNo: 'OB-002',
      postingDate: new Date('2026-04-16T00:00:00.000Z'),
      status: 'DRAFT',
      deletedAt: null,
    };
    const approvedHeader = {
      ...draftHeader,
      status: 'APPROVED',
      approvedBy: 'user-1',
      approvedAt: new Date('2026-04-16T01:00:00.000Z'),
      isLocked: true,
    };
    const lines = [
      {
        id: 'line-2',
        openingBalanceDocumentId: draftHeader.id,
        targetType: 'CASH',
        cashHolderId: 'cash-holder-1',
        signedAmount: '250',
      },
    ];

    prisma.openingBalanceDocument.create.mockResolvedValue(draftHeader);
    prisma.openingBalanceDocument.findUnique
      .mockResolvedValueOnce(draftHeader)
      .mockResolvedValueOnce(approvedHeader);
    prisma.openingBalanceDocument.update.mockResolvedValue(approvedHeader);
    prisma.openingBalanceLine.findMany.mockResolvedValue(lines);

    const result = await service.create({
      documentNo: 'OB-002',
      documentDate: '2026-04-16',
      postingDate: '2026-04-16',
      effectiveDate: '2026-04-16',
      createdBy: 'user-1',
      autoApprove: true,
      lines: [
        {
          targetType: 'CASH' as never,
          cashHolderId: 'cash-holder-1',
          signedAmount: '250',
        },
      ],
    });

    expect(prisma.openingBalanceDocument.update).toHaveBeenCalledWith({
      where: { id: 'opening-doc-2' },
      data: expect.objectContaining({
        status: 'APPROVED',
        approvedBy: 'user-1',
        isLocked: true,
      }),
    });
    expect(postingService.postOpeningBalance).toHaveBeenCalledWith(expect.anything(), draftHeader, lines);
    expect(prisma.approvalAction.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        documentId: 'opening-doc-2',
        fromStatus: 'DRAFT',
        toStatus: 'APPROVED',
        actionBy: 'user-1',
      }),
    });
    expect(result.header.status).toBe('APPROVED');
  });

  it('rejects cash opening balance lines without a cash holder', async () => {
    const prisma = createPrismaMock();
    const postingService = createPostingServiceMock();
    const service = new OpeningBalanceDocumentsService(prisma as never, postingService as never);

    await expect(
      service.create({
        documentNo: 'OB-003',
        documentDate: '2026-04-16',
        postingDate: '2026-04-16',
        effectiveDate: '2026-04-16',
        autoApprove: true,
        lines: [
          {
            targetType: 'CASH' as never,
            signedAmount: '250',
          },
        ],
      }),
    ).rejects.toThrow('سطر الرصيد النقدي يحتاج الحافظة والمبلغ.');

    expect(prisma.openingBalanceDocument.create).not.toHaveBeenCalled();
    expect(postingService.postOpeningBalance).not.toHaveBeenCalled();
  });
});
