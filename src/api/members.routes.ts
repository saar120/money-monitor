import type { FastifyInstance } from 'fastify';
import { createMember, listMembers, updateMember } from '../services/members.js';
import type { ErrorBody } from '../shared/api/common.js';
import {
  createMemberSchema,
  updateMemberSchema,
  type MemberResponse,
  type MembersResponse,
} from '../shared/api/members.js';
import { parseIntParam, sendServiceError, validateBody } from './helpers.js';

export async function membersRoutes(app: FastifyInstance) {
  app.get<{ Reply: MembersResponse }>('/api/members', async () => {
    return { members: listMembers(true) };
  });

  app.post<{ Reply: { 201: MemberResponse; '4xx': ErrorBody } }>(
    '/api/members',
    async (request, reply) => {
      const data = validateBody(createMemberSchema, request.body, reply);
      if (!data) return;
      const result = createMember(data);
      return reply.status(201).send({ member: result.member });
    },
  );

  app.patch<{
    Params: { id: string };
    Reply: { 200: MemberResponse; '4xx': ErrorBody };
  }>('/api/members/:id', async (request, reply) => {
    const id = parseIntParam(request.params.id, 'member id', reply);
    if (id === null) return;
    const data = validateBody(updateMemberSchema, request.body, reply);
    if (!data) return;
    const result = updateMember(id, data);
    if (!result.ok) {
      sendServiceError(reply, result);
      return;
    }
    return { member: result.member };
  });

  app.delete<{
    Params: { id: string };
    Reply: { 200: MemberResponse; '4xx': ErrorBody };
  }>('/api/members/:id', async (request, reply) => {
    const id = parseIntParam(request.params.id, 'member id', reply);
    if (id === null) return;
    const result = updateMember(id, { isActive: false });
    if (!result.ok) {
      sendServiceError(reply, result);
      return;
    }
    return { member: result.member };
  });
}
