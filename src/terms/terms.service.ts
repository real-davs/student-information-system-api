import { AuthenticationContext } from '@nestjs/authentication';
import { Injectable, NotFoundException } from '@nestjs/common';
import type { ListQuery, Page } from '../lib/list-query.js';
import type { User } from '../users/entities/user.entity.js';
import type { CreateTermDto } from './dto/create-term.dto.js';
import type { UpdateTermDto } from './dto/update-term.dto.js';
import type { Term } from './entities/term.entity.js';
import { found } from '../lib/utils.js';
import { termsList } from './terms.list.js';
import { TermsRepository } from './terms.repository.js';

const NOT_FOUND = 'Term not found';

@Injectable()
export class TermsService {
  constructor(
    private readonly termsRepository: TermsRepository,
    private readonly context: AuthenticationContext<User>,
  ) {}

  create(createTermDto: CreateTermDto): Promise<Term> {
    return this.termsRepository.create(createTermDto);
  }

  findAll(query: ListQuery): Promise<Page<Term>> {
    return this.termsRepository.findAll(termsList.window(query, this.context.requireUser()));
  }

  async findOne(id: string): Promise<Term> {
    return found(await this.termsRepository.findById(id), NOT_FOUND);
  }

  async update(id: string, updateTermDto: UpdateTermDto): Promise<Term> {
    return found(await this.termsRepository.update({ id, ...updateTermDto }), NOT_FOUND);
  }

  async remove(id: string): Promise<void> {
    if (!(await this.termsRepository.delete(id))) {
      throw new NotFoundException(NOT_FOUND);
    }
  }

  async setCurrent(id: string): Promise<Term> {
    return found(await this.termsRepository.setCurrent(id), NOT_FOUND);
  }
}
