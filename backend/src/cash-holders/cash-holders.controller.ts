import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { CashHoldersService } from './cash-holders.service';
import { CreateCashHolderDto } from './dto/create-cash-holder.dto';
import { UpdateCashHolderDto } from './dto/update-cash-holder.dto';
import { QueryCashHoldersDto } from './dto/query-cash-holders.dto';

@Controller('cash-holders')
export class CashHoldersController {
  constructor(private readonly cashHoldersService: CashHoldersService) {}

  @Post()
  create(@Body() dto: CreateCashHolderDto) {
    return this.cashHoldersService.create(dto);
  }

  @Get()
  findAll(@Query() query: QueryCashHoldersDto) {
    return this.cashHoldersService.findAll(query);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.cashHoldersService.findOne(id);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateCashHolderDto) {
    return this.cashHoldersService.update(id, dto);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.cashHoldersService.remove(id);
  }
}
