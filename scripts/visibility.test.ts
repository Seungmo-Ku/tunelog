// 공개 범위 규칙 테스트: node --experimental-strip-types --test scripts/*.test.ts (yarn test)
// 실제 MongoDB 없이 확인하려고, visibleFilter·userListFilter가 만드는 조건을 아래 작은 매처로 평가해서
// canView(단건 판정)와 모든 경우에 같은 결과인지 비교한다.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { canView, toViewer, userListFilter, visibleFilter, type Viewer, type VisibleDoc } from '../src/libs/api-server/visibility.ts'

// ---------- 이 테스트에서 쓰는 연산자만 지원하는 MongoDB 조건 매처 ($or, $in, $ne, 같음) ----------
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const matches = (doc: Record<string, any>, filter: Record<string, any>): boolean =>
    Object.entries(filter).every(([key, cond]) => {
        if (key === '$or') return (cond as Record<string, unknown>[]).some((f) => matches(doc, f))
        const v = doc[key]
        if (cond !== null && typeof cond === 'object' && !Array.isArray(cond)) {
            if ('$in' in cond) return (cond.$in as unknown[]).includes(v)
            if ('$ne' in cond) return v !== cond.$ne
            throw new Error('unsupported operator ' + JSON.stringify(cond))
        }
        return v === cond
    })

// ---------- 등장인물 ----------
const AUTHOR = 'author'
const viewers: Record<string, Viewer | null> = {
    비로그인: null,
    남: { id: 'stranger', followingUids: ['someone-else'] },
    팔로워: { id: 'follower', followingUids: ['x', AUTHOR] },
    본인: { id: AUTHOR, followingUids: [] }
}
const docs: Record<string, VisibleDoc> = {
    전체공개: { uid: AUTHOR, public: true, onlyFollowers: false, deleted: false },
    팔로워공개: { uid: AUTHOR, public: true, onlyFollowers: true, deleted: false },
    비공개: { uid: AUTHOR, public: false, onlyFollowers: false, deleted: false },
    '비공개+팔로워표시': { uid: AUTHOR, public: false, onlyFollowers: true, deleted: false },
    삭제됨: { uid: AUTHOR, public: true, onlyFollowers: false, deleted: true },
    '예전문서(onlyFollowers 없음)': { uid: AUTHOR, public: true, deleted: false }
}

// 기대값 표 — 면접에서 설명할 때 이 표가 규칙 그 자체
const expected: Record<string, Record<string, boolean>> = {
    전체공개: { 비로그인: true, 남: true, 팔로워: true, 본인: true },
    팔로워공개: { 비로그인: false, 남: false, 팔로워: true, 본인: true },
    비공개: { 비로그인: false, 남: false, 팔로워: false, 본인: true },
    '비공개+팔로워표시': { 비로그인: false, 남: false, 팔로워: false, 본인: true },
    삭제됨: { 비로그인: false, 남: false, 팔로워: false, 본인: false },
    '예전문서(onlyFollowers 없음)': { 비로그인: true, 남: true, 팔로워: true, 본인: true }
}

for (const [docName, doc] of Object.entries(docs)) {
    for (const [viewerName, viewer] of Object.entries(viewers)) {
        const want = expected[docName][viewerName]
        test(`${docName} × ${viewerName} → ${want ? '보임' : '안 보임'}`, () => {
            assert.equal(canView(doc, viewer), want, 'canView (댓글·좋아요·댓글 목록)')
            assert.equal(matches(doc, visibleFilter(viewer)), want, 'visibleFilter (단건 조회·피드·by-spotify-id)')
            assert.equal(matches(doc, userListFilter(AUTHOR, viewer)), want, 'userListFilter (사용자별 목록)')
        })
    }
}

test('사용자별 목록: 다른 사람 글은 섞이지 않음', () => {
    const other: VisibleDoc = { uid: 'other', public: true, onlyFollowers: false, deleted: false }
    for (const viewer of Object.values(viewers)) assert.equal(matches(other, userListFilter(AUTHOR, viewer)), false)
})

test('고치기 전 사용자별 목록 조건은 팔로워 공개 글을 남에게 보여줬음 (회귀 확인용)', () => {
    const oldFilter = { deleted: false, uid: AUTHOR, public: true } // 예전 user/[uid] 라우트의 조건
    assert.equal(matches(docs['팔로워공개'], oldFilter), true) // 버그: 비로그인·남에게도 보였음
    assert.equal(matches(docs['팔로워공개'], userListFilter(AUTHOR, viewers['남'])), false) // 수정 후
})

test('toViewer: findUserByCookie 결과를 문자열 id로', () => {
    assert.equal(toViewer(null), null)
    assert.deepEqual(toViewer({ _id: { toString: () => 'abc' }, followingUids: ['u1'] }), { id: 'abc', followingUids: ['u1'] })
    assert.deepEqual(toViewer({ _id: { toString: () => 'abc' } }), { id: 'abc', followingUids: [] })
})
