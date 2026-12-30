import { Body, Controller, Delete, Get, Headers, Param, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { ProductsService } from './products.service';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { QueryProductsDto } from './dto/query-products.dto';
import { ImportProductsDto } from './dto/import-products.dto';
import type { ProductAccessContext } from './products.service';
import {
  ManagerAuthDto,
  ProductsManagerBulkUpdateDto,
  QueryProductsManagerGridDto,
} from './dto/products-manager.dto';

@Controller('products')
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  @Post('manager/auth')
  managerAuth(@Body() dto: ManagerAuthDto) {
    return this.productsService.authenticateManager(dto.password);
  }

  @Get('manager/grid')
  managerGrid(
    @Headers('x-manager-password') managerPassword: string | undefined,
    @Query() query: QueryProductsManagerGridDto,
  ) {
    return this.productsService.findManagerGrid(managerPassword, query);
  }

  @Patch('manager/grid')
  managerBulkUpdate(
    @Headers('x-manager-password') managerPassword: string | undefined,
    @Body() dto: ProductsManagerBulkUpdateDto,
    @CurrentUser() user?: { sub?: string },
  ) {
    return this.productsService.updateManagerGrid(managerPassword, dto, user?.sub);
  }

  @Post()
  create(@Body() dto: CreateProductDto) {
    return this.productsService.create(dto);
  }

  @Post('import')
  import(@Body() dto: ImportProductsDto) {
    return this.productsService.import(dto);
  }

  @Get('categories')
  findCategories(@Query() query: { page?: number; pageSize?: number; search?: string; includeDeleted?: boolean }) {
    return this.productsService.findCategories(query);
  }

  @Post('categories')
  createCategory(@Body() dto: { code?: string; name?: string; notes?: string; isActive?: boolean }) {
    return this.productsService.createCategory(dto);
  }

  @Get('categories/:id')
  findCategory(@Param('id') id: string) {
    return this.productsService.findCategory(id);
  }

  @Patch('categories/:id')
  updateCategory(@Param('id') id: string, @Body() dto: { name?: string }) {
    return this.productsService.updateCategory(id, dto);
  }

  @Delete('categories/:id')
  removeCategory(@Param('id') id: string) {
    return this.productsService.removeCategory(id);
  }

  @Get('origins')
  findOrigins(@Query() query: { page?: number; pageSize?: number; search?: string; includeDeleted?: boolean }) {
    return this.productsService.findOrigins(query);
  }

  @Post('origins')
  createOrigin(@Body() dto: { code?: string; name?: string; notes?: string; isActive?: boolean }) {
    return this.productsService.createOrigin(dto);
  }

  @Get('origins/:id')
  findOrigin(@Param('id') id: string) {
    return this.productsService.findOrigin(id);
  }

  @Patch('origins/:id')
  updateOrigin(@Param('id') id: string, @Body() dto: { code?: string; name?: string; notes?: string; isActive?: boolean }) {
    return this.productsService.updateOrigin(id, dto);
  }

  @Delete('origins/:id')
  removeOrigin(@Param('id') id: string) {
    return this.productsService.removeOrigin(id);
  }

  @Get()
  findAll(
    @Query() query: QueryProductsDto,
    @CurrentUser() user?: ProductAccessContext,
  ) {
    return this.productsService.findAll(query, user);
  }

  @Get(':id')
  findOne(
    @Param('id') id: string,
    @CurrentUser() user?: ProductAccessContext,
  ) {
    return this.productsService.findOne(id, user);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateProductDto) {
    return this.productsService.update(id, dto);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.productsService.remove(id);
  }
}
