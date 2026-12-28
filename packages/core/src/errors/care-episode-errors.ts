import { DomainError } from './domain-error';

/** Người bệnh đã có hồ sơ cùng loại đang mở (gói Sản phụ khoa S0, #359): không mở thêm, không mở lại hồ sơ khác. 409. */
export class CareEpisodeAlreadyOpenError extends DomainError {
  readonly code = 'CARE_EPISODE_ALREADY_OPEN';

  constructor() {
    super('Người bệnh đang có hồ sơ cùng loại chưa đóng. Đóng hồ sơ đó trước.');
  }
}

/** Hồ sơ đã đóng: không gắn thêm lượt khám, không đóng lần nữa. 409. */
export class CareEpisodeClosedError extends DomainError {
  readonly code = 'CARE_EPISODE_CLOSED';

  constructor() {
    super('Hồ sơ này đã đóng. Mở lại hồ sơ rồi thử lại.');
  }
}

/** Lượt khám đang nằm trong hồ sơ dài hạn khác, hoặc không còn gắn vào hồ sơ này, hoặc đã huỷ. 409. */
export class CareEpisodeEncounterConflictError extends DomainError {
  readonly code = 'CARE_EPISODE_ENCOUNTER_CONFLICT';

  constructor(message: string) {
    super(message);
  }
}

/** Ngày mở, ngày đóng không hợp lệ so với ngày sinh, hôm nay hoặc nhau; hoặc loại hồ sơ không hợp giới tính. 400. */
export class CareEpisodeInvalidError extends DomainError {
  readonly code = 'CARE_EPISODE_INVALID';

  constructor(message: string) {
    super(message);
  }
}
