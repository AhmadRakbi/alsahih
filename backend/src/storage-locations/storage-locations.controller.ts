import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { StorageLocationsService } from './storage-locations.service';
import { CreateStorageLocationDto } from './dto/create-storage-location.dto';
import { UpdateStorageLocationDto } from './dto/update-storage-location.dto';
import { QueryStorageLocationsDto } from './dto/query-storage-locations.dto';

@Controller('storage-locations')
export class StorageLocationsController {
  constructor(private readonly storageLocationsService: StorageLocationsService) {}

  @Post()
  create(@Body() dto: CreateStorageLocationDto) {
    return this.storageLocationsService.create(dto);
  }

  @Get()
  findAll(@Query() query: QueryStorageLocationsDto) {
    return this.storageLocationsService.findAll(query);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.storageLocationsService.findOne(id);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateStorageLocationDto) {
    return this.storageLocationsService.update(id, dto);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.storageLocationsService.remove(id);
  }
}
