export interface ICommentResponse {
    commentId: string,
    userNameComment: string,
    commentMessage: string,
    phoneNumber: string,
    userIdComment: string,
    commentCreatedAt: string,
    linkId?: number,
    postId?: string
}

export interface IGetCmtPublicResponse {
    hasData: boolean
    data?: ICommentResponse
}