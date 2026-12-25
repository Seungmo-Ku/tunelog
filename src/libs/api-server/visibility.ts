// 공개 범위(public·onlyFollowers·deleted) 규칙을 한 곳에 모은 것.
// 저널·평점·탑스터의 단건 조회, 사용자별 목록, 커뮤니티 피드, 댓글·좋아요 API가 모두 이 함수를 쓴다.
// mongoose·next를 import하지 않아서 scripts/visibility.test.ts에서 바로 테스트할 수 있다.
//
// 규칙
// - 삭제된 글(deleted)은 아무도 못 본다 (작성자 포함)
// - 작성자 본인은 자기 글을 모두 본다 (비공개·팔로워 공개 포함)
// - 비공개(public=false)는 작성자만
// - 전체 공개(public=true, onlyFollowers=false)는 누구나 (비로그인 포함)
// - 팔로워 공개(public=true, onlyFollowers=true)는 작성자를 팔로우하는 로그인 사용자만

export interface Viewer {
    id: string
    followingUids: string[]
}

export interface VisibleDoc {
    uid: string
    public?: boolean
    onlyFollowers?: boolean
    deleted?: boolean
}

/** findUserByCookie() 결과(없으면 null)를 Viewer로 */
export const toViewer = (user: { _id: { toString(): string }, followingUids?: unknown[] } | null | undefined): Viewer | null =>
    user ? { id: user._id.toString(), followingUids: (user.followingUids ?? []).map(String) } : null

/** 이미 읽어 온 글 하나를 viewer가 볼 수 있는지 */
export const canView = (doc: VisibleDoc, viewer: Viewer | null): boolean => {
    if (doc.deleted) return false
    if (viewer && String(doc.uid) === viewer.id) return true
    if (!doc.public) return false
    if (!doc.onlyFollowers) return true
    return !!viewer && viewer.followingUids.includes(String(doc.uid))
}

/** 목록 조회용 MongoDB 조건. canView와 같은 규칙 (onlyFollowers 필드가 없는 예전 문서는 전체 공개로 봄 — 스키마 기본값 false와 같음) */
export const visibleFilter = (viewer: Viewer | null) => ({
    deleted: false,
    $or: viewer
        ? [
            { public: true, onlyFollowers: { $ne: true } },
            { public: true, onlyFollowers: true, uid: { $in: viewer.followingUids } },
            { uid: viewer.id }
        ]
        : [
            { public: true, onlyFollowers: { $ne: true } }
        ]
})

/** 특정 사용자(uid)의 글 목록 조건. 본인이면 비공개까지, 남이면 visibleFilter 규칙 */
export const userListFilter = (uid: string, viewer: Viewer | null) =>
    viewer && viewer.id === uid
        ? { deleted: false, uid }
        : { ...visibleFilter(viewer), uid }
