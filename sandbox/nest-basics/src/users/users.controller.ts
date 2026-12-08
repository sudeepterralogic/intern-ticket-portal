import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';

import { UsersService } from './users.service.js';
import { CreateUserDto } from './dto/create-user.dto.js';
import { UpdateUserDto } from './dto/update-user.dto.js';
import { ListUsersQueryDto } from './dto/list-users-query.dto.js';

import { Roles } from '../common/decorators/roles.decorator.js';

import { UserRole } from './user-role.enum.js';

// Every /users route: ADMIN only.
// (@Roles on the class applies to all methods; the global RolesGuard checks it.)
@Controller('users')
@Roles(UserRole.ADMIN)
export class UsersController {
  constructor(
    private readonly usersService: UsersService,
  ) {}

  @Post()
  create(@Body() dto: CreateUserDto) {
    return this.usersService.create(dto);
  }

  // GET /users?page=1&limit=10&search=john&role=Agent
  @Get()
  findAll(@Query() query: ListUsersQueryDto) {
    return this.usersService.findAll(query);
  }

  // GET /users/agents -> every agent's id + name (for the "Assigned To" filter).
  // Open to every logged-in role; sends NO email, username or password.
  // Must stay above @Get(':id'), or "agents" would be read as an id.
  @Get('agents')
  @Roles(UserRole.ADMIN, UserRole.AGENT, UserRole.USER)
  listAgentNames() {
    return this.usersService.listAgentNames();
  }

  @Get(':id')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.usersService.findOne(id);
  }

  // PUT is what the task asks for (the frontend uses it)
  @Put(':id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateUserDto,
  ) {
    return this.usersService.update(id, dto);
  }

  // PATCH does the same, so nothing that uses it breaks.
  // (It needs its own method: stacking @Put and @Patch on one method
  // registers only one of them.)
  @Patch(':id')
  patch(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateUserDto,
  ) {
    return this.usersService.update(id, dto);
  }

  @Delete(':id')
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.usersService.remove(id);
  }
}
