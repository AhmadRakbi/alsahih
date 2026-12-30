import { SubscriptionStatus, UserStatus } from '@prisma/client';

type UserAccessState = {
  status: UserStatus;
  subscriptionStatus: SubscriptionStatus;
  subscriptionStartDate?: Date | null;
  subscriptionEndDate?: Date | null;
};

export function getUserAccessBlockReason(user: UserAccessState, now = new Date()) {
  if (user.status !== UserStatus.ACTIVE) {
    return 'الحساب غير نشط. يرجى التواصل مع الإدارة.';
  }

  if (user.subscriptionStatus === SubscriptionStatus.SUSPENDED) {
    return 'تم إيقاف الاشتراك لهذا الحساب. يرجى التواصل مع الإدارة.';
  }

  if (user.subscriptionStatus === SubscriptionStatus.EXPIRED) {
    return 'الاشتراك منتهي. يرجى تجديد الاشتراك للمتابعة.';
  }

  if (user.subscriptionStartDate && now < getDateOnlyStart(user.subscriptionStartDate)) {
    return 'الاشتراك لم يبدأ بعد. يرجى التواصل مع الإدارة.';
  }

  if (user.subscriptionEndDate && now >= getDateOnlyNextDay(user.subscriptionEndDate)) {
    return 'الاشتراك منتهي. يرجى تجديد الاشتراك للمتابعة.';
  }

  return null;
}

function getDateOnlyStart(value: Date) {
  return new Date(value.getFullYear(), value.getMonth(), value.getDate());
}

function getDateOnlyNextDay(value: Date) {
  return new Date(value.getFullYear(), value.getMonth(), value.getDate() + 1);
}
