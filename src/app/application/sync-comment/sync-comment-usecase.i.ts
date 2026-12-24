export interface CommentData {
  commentId: string;
  userNameComment: string;
  commentMessage: string;
  phoneNumber: string;
  userIdComment: string;
  commentCreatedAt: string;
}

export enum KEY_QUEUE {
    COMMENT = 'comment'
}

export enum KEY_HANDLE_QUEUE {
    ADD_COMMENT = 'add-comment',
}