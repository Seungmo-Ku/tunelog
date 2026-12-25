import { NextRequest, NextResponse } from 'next/server'
import { isEmpty } from 'lodash'
import { connectDB } from '@/libs/api-server/mongoose'
import { findUserByCookie } from '@/libs/utils/password'
import { Rating } from '@/models/rating-schema.model'
import { toViewer, userListFilter } from '@/libs/api-server/visibility'


export const GET = async (req: NextRequest, { params }: { params: Promise<{ uid: string }> }) => { // 모든 rating 가져오기
    const { uid } = await params
    const { searchParams } = new URL(req.url)
    const limit = !isEmpty(searchParams.get('limit')) ? parseInt(searchParams.get('limit')!) : 10
    const cursor = searchParams.get('cursor') // updatedAt 값 (ISO string)
    const type = (searchParams.get('type') ?? 'all') as 'album' | 'artist' | 'track' | 'all'
    const sort = (searchParams.get('sort') ?? 'newest') as 'newest' | 'oldest'
    
    await connectDB()
    const user = await findUserByCookie()
    // 남의 목록이면 비공개·팔로워 공개(내가 팔로우 안 한 경우)를 뺀다 — 예전엔 public만 봐서 팔로워 공개 글이 모두에게 나갔음
    const queryUser = userListFilter(uid, toViewer(user))
    const queryBase = type === 'all' ? queryUser : { ...queryUser, type }
    const sortDirection = sort === 'newest' ? -1 : 1
    
    const query = cursor
                  ? { createdAt: { $lt: new Date(cursor) }, ...queryBase }
                  : { ...queryBase }
    
    const ratings = await Rating.find(query)
                                .select('-password')
                                .sort({ createdAt: sortDirection })
                                .limit(limit)
    
    const nextCursor = ratings.length === limit ? ratings[ratings.length - 1].createdAt.toISOString() : null
    
    return NextResponse.json({
        data: ratings,
        nextCursor
    })
}