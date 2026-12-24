import { NextRequest, NextResponse } from 'next/server'
import { connectDB } from '@/libs/api-server/mongoose'
import { findUserByCookie } from '@/libs/utils/password'
import { Journal } from '@/models/journal-schema.model'
import { isEmpty } from 'lodash'
import { IReply } from '@/libs/interfaces/rating.interface'
import { canView, toViewer } from '@/libs/api-server/visibility'


export const POST = async (req: NextRequest, { params }: { params: Promise<{ id: string }> }) => {
    const { id } = await params
    await connectDB()
    const user = await findUserByCookie()
    if (!user) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    const journal = await Journal.findById(id)
    // 볼 수 없는 글(비공개·팔로워 공개·삭제)에는 댓글을 못 달고, 존재 여부도 알려주지 않는다
    if (!journal || !canView(journal, toViewer(user))) {
        return NextResponse.json({ error: 'Journal not found' }, { status: 404 })
    }
    const body = await req.json()
    const { comment, author } = body
    if (!comment || typeof comment !== 'string' || comment.trim() === '' || comment.length > 500) {
        return NextResponse.json({ error: 'Invalid comment' }, { status: 400 })
    }
    const newReply = {
        comment,
        author: author || '',
        uid: user._id.toString(),
        isEdited: false,
        deleted: false,
        likedUids: []
    }
    journal.replies.push(newReply)
    await journal.save()
    
    // 예전엔 글 전체(toObject)를 돌려줘서 본문·다른 댓글까지 나갔음 → 방금 만든 댓글만 (클라이언트 타입 ReplyResponse = IReply와 같음)
    const created = journal.replies[journal.replies.length - 1]
    return NextResponse.json(created, { status: 201 }) // 201 Created
}

export const GET = async (req: NextRequest, { params }: { params: Promise<{ id: string }> }) => {
    const { id } = await params
    const { searchParams } = new URL(req.url)
    const limit = !isEmpty(searchParams.get('limit')) ? parseInt(searchParams.get('limit')!) : 10
    const cursor = searchParams.get('cursor') // updatedAt 값 (ISO string)
    
    await connectDB()
    const user = await findUserByCookie()
    const journal = await Journal.findById(id)
    if (!journal || !canView(journal, toViewer(user))) {
        return NextResponse.json({ error: 'Journal not found' }, { status: 404 })
    }
    let replies = (journal.replies as IReply[]).filter(reply => !reply.deleted)
    replies = [...replies].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    )
    if (cursor) {
        replies = replies.filter(reply => new Date(reply.createdAt) < new Date(cursor))
    }
    const pagedReplies = replies.slice(0, limit)
    const nextCursor = (pagedReplies.length === limit && !isEmpty(pagedReplies)) ? pagedReplies[pagedReplies.length - 1].createdAt.toISOString() : null
    
    return NextResponse.json({
        data: pagedReplies,
        nextCursor
    })
}